import "../../model";
import { newPlayerSave, PlayerModeController, Prompt } from "../playerModeController";
import { newGame } from "../testing";
import { seededRand } from "./random";
import {
    generateScramble,
    isScrambleWord,
    SCRAMBLE_ROUNDS,
    ScrambleComp,
    scrambleSeconds,
    suddenScore,
    suddenWord,
    wordLength,
} from "./wordScramble";

describe("Word Scramble", () => {
    it("deals a word for each length, 3 to 8 letters, never already unscrambled", () => {
        for (let seed = 1; seed <= 200; seed++) {
            const words = generateScramble(seededRand(seed));
            expect(words.map((w) => w.word.length)).toEqual([3, 4, 5, 6, 7, 8]);
            words.forEach((w) => {
                expect(w.letters.slice().sort()).toEqual(w.word.split("").sort());
                expect(isScrambleWord(w.word, w.letters)).toBe(true);
                expect(isScrambleWord(w.letters.join(""), w.letters)).toBe(false);
            });
        }
    });

    it("any word the letters make counts, but only with all of them", () => {
        const letters = "TAE".split("");
        ["TEA", "EAT", "ATE"].forEach((w) => expect(isScrambleWord(w, letters)).toBe(true));
        expect(isScrambleWord("TAE", letters)).toBe(false);
        expect(isScrambleWord("CLOUD", "DUOLC".split(""))).toBe(true);
        expect(isScrambleWord("COULD", "DUOLC".split(""))).toBe(true);
        expect(isScrambleWord("CLOUDS", "DUOLC".split(""))).toBe(false);
    });

    it("gives 10 seconds plus 5 a letter", () => {
        expect(scrambleSeconds(3)).toBe(25);
        expect(scrambleSeconds(8)).toBe(50);
    });

    it("sudden death: everyone out replays the round, everyone through goes on, past the last word a letter fewer each time", () => {
        // out of the 5-letter word (2 words got through): it's played again
        expect(wordLength(2)).toBe(5);
        expect(suddenScore(2, false, 0)).toBe(2);
        expect(suddenScore(2, true, 5)).toBe(3);
        expect(wordLength(3)).toBe(6);
        // through all six: the 8-letter word, first to get it wins; nobody gets it, then 7 letters, 6...
        expect(wordLength(6)).toBe(8);
        expect(suddenScore(6, false, 0)).toBe(7);
        expect(wordLength(7)).toBe(7);
        expect(wordLength(8)).toBe(6);
        expect(wordLength(40)).toBe(3);
        const quick = suddenScore(6, true, 5);
        const slow = suddenScore(6, true, 30);
        expect(quick).toBeGreaterThan(slow);
        expect(slow).toBeGreaterThan(suddenScore(6, false, 0));
        expect(suddenWord(seededRand(3), 7).word).toHaveLength(7);
    });

    it("bots go out somewhere along the way, the better ones later", () => {
        const ctx = { seed: 5, gameState: null as any, history: [], participants: [] };
        const avg = (skill: number) => {
            let total = 0;
            for (let i = 0; i < 300; i++) {
                const r = ScrambleComp.simulate(ctx, skill, seededRand(i + 1));
                expect(r.score).toBe((r.answers || []).filter(Boolean).length);
                expect(r.score).toBeLessThanOrEqual(SCRAMBLE_ROUNDS);
                total += r.score;
            }
            return total / 300;
        };
        expect(avg(0.9)).toBeGreaterThan(avg(0.1));
        // in sudden death, a bot plays one word
        const sd = ScrambleComp.simulate({ ...ctx, level: 6 }, 0.5, seededRand(1));
        expect(sd.answers).toHaveLength(1);
    });

    it("a tie goes to sudden death on the word they went out on", () => {
        const controller = new PlayerModeController(newPlayerSave(newGame(8), [0]));
        let prompt: Prompt | null = null;
        controller.prompt$.subscribe((p) => (prompt = p));
        const c = controller as any;
        let winner: number | undefined;
        const results = [0, 1].map((id) => ({ id, score: 2, answers: [true, true, false], picks: [3, 5, 30] }));
        c.settleTie("HoH", ScrambleComp, [0, 1], 99, results, (id: number) => (winner = id));
        for (let i = 0; i < 40 && winner === undefined; i++) {
            const p = prompt as Prompt | null;
            if (!p) break;
            if (p.kind === "handoff") p.next();
            else if (p.kind === "compPlay") {
                expect(p.suddenDeath!.level).toBeDefined();
                if (p.suddenDeath!.round === 1) expect(p.suddenDeath!.level).toBe(2);
                p.onScore(suddenScore(p.suddenDeath!.level!, false, 0)); // the player never gets it
            } else if (p.kind === "knockout") p.onDone();
            else break;
        }
        expect(winner).toBe(1);
    });
});
