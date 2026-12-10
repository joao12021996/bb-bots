import { GameState, PlayerProfile } from "../model";
import { newPlayerSave, PlayerModeController, Prompt } from "./playerModeController";
import { bringUp, forgiveness, memoriesOf, memoryText, standout } from "./social/memories";
import { emptyLedger } from "./social/promises";
import { setRelationship } from "./social/relationships";
import { botConversations } from "./social/houseTalk";
import { hashcode } from "../utils";
import { seededRand } from "./comps/random";
import { answer, answerLabels, jurorHint, juryQuestions } from "./social/finale";
import { emptyJury, addGrudge } from "./social/jury";
import { MutableGameState } from "../model";

function atSocial(seed = 1) {
    const cast: PlayerProfile[] = Array.from({ length: 8 }, (_, i) => ({ name: `HG${i}`, imageURL: "", social: 8 }));
    const controller = new PlayerModeController(newPlayerSave(new GameState({ players: cast, jury: 3 }), [0], undefined, undefined, { seed }));
    let prompt: Prompt | null = null;
    controller.prompt$.subscribe((p) => (prompt = p));
    controller.start();
    if ((prompt as any).kind === "scene") controller.continue();
    expect((prompt as any).kind).toBe("social");
    return controller;
}

describe("what houseguests remember", () => {
    const ledger = () => {
        const l = emptyLedger();
        l.pledges.push({ id: 1, kind: "veto", fromId: 0, toId: 5, week: 2, status: "broken", known: true });
        l.pledges.push({ id: 2, kind: "safety", fromId: 0, toId: 5, week: 3, status: "kept" });
        l.pledges.push({ id: 3, kind: "final2", fromId: 0, toId: 5, week: 3, status: "broken", known: false }); // they never found out
        l.claims.push({ id: 4, kind: "vote", fromId: 0, toId: 5, aboutId: 2, week: 4, caught: true });
        return l;
    };
    const history = [
        { week: 1, hohId: 0, firstNomineeIds: [5, 6], nomineeIds: [5, 6], evictedIds: [6] },
        { week: 2, hohId: 3, firstNomineeIds: [5, 4], nomineeIds: [2, 4], povId: 0, evictedIds: [4] },
        { week: 3, hohId: 0, firstNomineeIds: [2, 7], nomineeIds: [5, 7], povId: 2, evictedIds: [7] },
    ];

    it("reads it all off the season: nominations, the veto, promises and lies, with the week", () => {
        const mem = memoriesOf({ history, ledger: ledger(), moves: [{ week: 4, kind: "backstab", actorId: 0, targetId: 5, text: "", weight: 2 }] }, 5, 0);
        expect(mem.map((m) => `${m.kind}:${m.week}`)).toEqual(["nominated:1", "saved:2", "brokePromise:2", "renominated:3", "keptPromise:3", "lied:4", "backstabbed:4"]);
        // nothing about anyone else, or about themselves
        expect(memoriesOf({ history, ledger: ledger() }, 5, 3).map((m) => m.kind)).toEqual(["nominated"]); // HG3's HoH week
        expect(memoriesOf({ history, ledger: ledger() }, 5, 2)).toEqual([]);
        expect(memoriesOf({ history, ledger: ledger() }, 5, 5)).toEqual([]);
        // this week's nominations count before they're in the history
        expect(memoriesOf({ history: [], ledger: emptyLedger(), current: { week: 1, hohId: 0, nomineeIds: [5] } }, 5, 0)[0].kind).toBe("nominated");
    });

    it("brings up the worst (or the best), in words", () => {
        const mem = memoriesOf({ history, ledger: ledger() }, 5, 0);
        expect(standout(mem, true)!.kind).toBe("saved");
        expect(standout(mem, false)!.kind).toBe("brokePromise");
        expect(memoryText(standout(mem, false)!, "Andre")).toBe("Andre promised me the veto in week 2, and broke it.");
        expect(bringUp(mem[0], "k")).toMatch(/^You put me on the block in week 1\. /);
        expect(standout([], false)).toBeUndefined();
        // the grudging don't forgive a backstab
        expect(forgiveness({ kind: "backstabbed", week: 2, amount: -0.45 }, true, "x").amount).toBeLessThan(0.02);
    });

    it("asked where you stand, a bot says what it remembers; sorry helps once", () => {
        const c = atSocial();
        c.state.history = [{ week: 0, hohId: 0, firstNomineeIds: [3, 4], nomineeIds: [3, 4], evictedIds: [] } as any];
        (c as any).mutate((gs: MutableGameState) => setRelationship(gs, 0, 3, -0.4));
        const asked = c.talkToBot(3, "Are we good?")!;
        expect(asked.lines[1].text).toContain("You put me on the block in week 0.");
        const sorry = c.talkToBot(3, "I'm sorry I nominated you")!;
        expect(sorry.lines[1].text).toMatch(/week 0/i);
        expect(c.state.forgiven).toEqual(["3:0:nominated:0"]);
        const again = c.talkToBot(3, "sorry")!;
        expect(again.lines[1].text).not.toMatch(/week 0/i);
        expect(c.state.forgiven!.length).toBe(1);
    });

    it("gossip comes with a reason when there is one", () => {
        const cast: PlayerProfile[] = Array.from({ length: 4 }, (_, i) => ({ name: `HG${i}`, imageURL: "" }));
        let withWhy = 0;
        for (let seed = 1; seed < 80; seed++) {
            const gs = new MutableGameState(new GameState({ players: cast, jury: 0 }));
            // 1 and 2 are friends; both have feelings about 3
            setRelationship(gs, 1, 2, 0.1);
            setRelationship(gs, 0, 3, -0.6);
            setRelationship(gs, 1, 3, -0.6);
            setRelationship(gs, 2, 3, -0.6);
            const talks = botConversations(gs, [], 1, 1, seededRand(hashcode(`s${seed}`)), {
                memory: (from, about, good) => (good ? undefined : memoryText({ kind: "nominated", week: 2, amount: -0.3 }, gs.houseguests[about].name)),
            });
            talks.filter((t) => t.kind === "gossip" && t.good === false).forEach((t) => {
                if (/put me on the block in week 2/.test(t.lines[0].text)) withWhy++;
            });
        }
        expect(withWhy).toBeGreaterThan(0);
    });

    it("jurors name the week they remember", () => {
        const jury = emptyJury();
        addGrudge(jury, 7, 1, -0.4, "put me on the block");
        const gs = new GameState({ players: Array.from({ length: 8 }, (_, i) => ({ name: `HG${i}`, imageURL: "" })), jury: 3 });
        const qs = juryQuestions(gs, jury, [1, 2], [7], (j, f, reason) => (reason === "put me on the block" ? 4 : undefined));
        expect(qs.find((q) => q.finalistId === 1)!.question).toBe("Why did you put me on the block in week 4?");
        expect(juryQuestions(gs, jury, [1, 2], [7]).find((q) => q.finalistId === 1)!.question).toBe("Why did you put me on the block?");
    });

    it("a juror you helped asks about it, and the heart and the head want different answers", () => {
        const gs = new GameState({ players: Array.from({ length: 8 }, (_, i) => ({ name: `HG${i}`, imageURL: "" })), jury: 3 });
        const ask = () => juryQuestions(gs, emptyJury(), [1, 2], [7], undefined, (j, f) => (f === 1 ? { kind: "saved", week: 5 } : undefined));
        const q = ask().find((x) => x.finalistId === 1)!;
        expect(q.favour).toBe("saved");
        expect(q.question).toBe("You used the veto on me in week 5. Was that for me, or for your game?");
        expect(answerLabels(q).sorry).toContain("For you");
        // nothing held against them, nothing done for them: a general question
        expect(ask().find((x) => x.finalistId === 2)!.favour).toBeUndefined();
        const swayAfter = (a: "own" | "sorry", type: "bitter" | "objective") => {
            const jury = emptyJury();
            answer(gs, jury, q, a, type);
            return jury.sway[7][1];
        };
        expect(swayAfter("sorry", "bitter")).toBeGreaterThan(swayAfter("own", "bitter"));
        expect(swayAfter("own", "objective")).toBeGreaterThan(swayAfter("sorry", "objective"));
        // they answer in their own words
        expect(answer(gs, emptyJury(), q, "sorry", "bitter")).toMatch(/HG7: "[^"]+"$/);
        expect(jurorHint("HG7", "bitter")).toContain("heart");
        expect(jurorHint("HG7", "objective")).toContain("better game");
    });
});
