import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import "../../model";
import { newPlayerSave, PlayerModeController, Prompt, Step } from "../playerModeController";
import { newGame } from "../testing";
import { CompDefinition, SUDDEN_DEATH_WORST } from "./compTypes";
import { NextRoundButton, ROUND_WAIT_MS, StageContext, StageInfo } from "./compUi";

// A comp in rounds where everyone scores what `round` says for their first round (by who they are).
function roundComp(firstRound: (id: number, seed: number) => number): CompDefinition {
    return {
        id: "test-rounds",
        name: "Test Rounds",
        emoji: "🧪",
        kind: "quiz",
        rules: "",
        maxSeconds: 60,
        Component: () => null,
        simulate: (ctx) => ({ score: 0, picks: [firstRound(ctx.playerId!, ctx.seed), 0, 0] }),
        botScore: () => 0,
        format: (s) => String(s),
        progress: (r, n) => (r.picks || []).slice(0, n).reduce<number>((a, b) => a + Number(b), 0),
    };
}

function setup(humans: number[]) {
    const controller = new PlayerModeController(newPlayerSave(newGame(8), humans));
    let prompt: Prompt | null = null;
    controller.prompt$.subscribe((p) => (prompt = p));
    const c = controller as any;
    return { controller, c, current: () => prompt as Prompt | null };
}

// three rounds in the comp itself
const results = [1, 2].map((id) => ({ id, score: 3, picks: [1, 1, 1] }));

describe("sudden death", () => {
    it("a tie in a comp played in rounds: the tied play on until one of them is ahead", () => {
        const { c, current } = setup([]);
        let winner: number | undefined;
        // level in the first sudden-death round, then HG2 pulls ahead
        const comp = roundComp((id, seed) => (seed === c.hash1 ? 5 : id === 2 ? 7 : 4));
        c.hash1 = require("../../utils").hashcode(`99:sudden:1`);
        c.settleTie("HoH", comp, [1, 2], 99, results, (id: number) => (winner = id));
        const first = current() as Extract<Prompt, { kind: "knockout" }>;
        expect(first.kind).toBe("knockout");
        expect(first.name).toBe("Sudden death");
        expect(first.winnerId).toBeUndefined();
        expect(first.lines[0]).toMatch(/round 1.*still level/);
        first.onDone();
        const second = current() as Extract<Prompt, { kind: "knockout" }>;
        expect(second.winnerId).toBe(2);
        expect(second.lines[0]).toMatch(/round 2: HG2 comes out ahead/);
        second.onDone();
        expect(winner).toBe(2);
    });

    it("goes no longer than the comp itself: then the tiebreaker settles it", () => {
        const { c, current } = setup([]);
        const comp = roundComp(() => 5); // never anyone ahead
        c.settleTie("HoH", comp, [1, 2], 99, results, () => undefined);
        for (let round = 1; round <= 3; round++) {
            const p = current() as Extract<Prompt, { kind: "knockout" }>;
            expect(p.kind).toBe("knockout");
            expect(p.lines[0]).toMatch(new RegExp(`round ${round}`));
            if (round === 3) expect(p.lines[1]).toMatch(/tiebreaker/);
            p.onDone();
        }
        // after three rounds of sudden death (as many as the comp had): Hide the Veto
        expect(["hideResults", "hideTiebreak"]).toContain(current()!.kind);
    });

    it("a player plays one fresh round of the comp, and a round they didn't get through scores last", () => {
        const { c, current } = setup([0]);
        let winner: number | undefined;
        const comp = roundComp(() => 5);
        c.settleTie("HoH", comp, [0, 1], 99, results.map((r, i) => ({ ...r, id: i })), (id: number) => (winner = id));
        let p = current()!;
        if (p.kind === "handoff") {
            p.next();
            p = current()!;
        }
        expect(p.kind).toBe("compPlay");
        const play = p as Extract<Prompt, { kind: "compPlay" }>;
        expect(play.suddenDeath).toEqual({ round: 1, rounds: 3 });
        expect(play.seed).not.toBe(99); // a fresh round
        expect(play.participants.map((h) => h.id)).toEqual([0, 1]);
        play.onScore(SUDDEN_DEATH_WORST);
        const out = current() as Extract<Prompt, { kind: "knockout" }>;
        expect(out.winnerId).toBe(1);
        out.onDone();
        expect(winner).toBe(1);
    });

    it("a comp not played in rounds goes straight to the tiebreaker", () => {
        const { c, current } = setup([]);
        const comp = { ...roundComp(() => 5), progress: undefined };
        c.settleTie("HoH", comp, [1, 2], 99, results, () => undefined);
        expect(["hideResults", "hideTiebreak"]).toContain(current()!.kind);
    });
});

describe("a tie for a secret Head of Household", () => {
    // HG0 (the player) and HG1 tie for first, out of five who played
    const field = [0, 1, 2, 3, 4].map((id) => ({ id, score: id < 2 ? 3 : 1, picks: [1, 1, id < 2 ? 1 : 0] }));
    function secretSetup() {
        const s = setup([0]);
        s.c.state.week.secretHoh = true;
        s.c.state.step = Step.Hoh;
        return s;
    }
    const play = (current: () => Prompt | null) => {
        let p = current()!;
        if (p.kind === "handoff") {
            p.next();
            p = current()!;
        }
        return p;
    };

    it("sudden death doesn't show who you're up against, during the round or after it", () => {
        const { c, controller, current } = secretSetup();
        const other = controller.player(1).name;
        let winner: number | undefined;
        c.settleTie("Head of Household Competition", roundComp(() => 5), [0, 1], 99, field, (id: number) => (winner = id));
        const p = play(current);
        expect(p.kind).toBe("compPlay");
        const round = p as Extract<Prompt, { kind: "compPlay" }>;
        expect(round.suddenDeath).toEqual({ round: 1, rounds: 3, secret: true });
        // the round's line-up is everyone who played the comp, not just the two tied
        expect(round.participants.map((h) => h.id)).toEqual([0, 1, 2, 3, 4]);
        expect(round.opponents).toEqual([]);
        round.onScore(5); // level again
        const board = current() as Extract<Prompt, { kind: "knockout" }>;
        expect(board.kind).toBe("knockout");
        expect(board.remaining).toEqual([]);
        expect(board.out).toEqual([]);
        expect(board.winnerId).toBeUndefined();
        expect(board.lines.join(" ")).not.toContain(other);
        expect(Object.keys(board.captions || {})).toEqual([]);
        board.onDone();
        // round 2: HG1 gets ahead, and the board still says nothing
        const second = play(current) as Extract<Prompt, { kind: "compPlay" }>;
        expect(second.suddenDeath).toEqual({ round: 2, rounds: 3, secret: true });
        second.onScore(SUDDEN_DEATH_WORST);
        const after = current() as Extract<Prompt, { kind: "knockout" }>;
        expect(after.remaining).toEqual([]);
        expect(after.winnerId).toBeUndefined();
        expect(after.lines.join(" ")).not.toContain(other);
        after.onDone();
        expect(winner).toBe(1);
    });

    it("Hide the Veto doesn't name who else is tied", () => {
        const { c, current } = secretSetup();
        c.settleTie("Head of Household Competition", { ...roundComp(() => 5), progress: undefined }, [0, 1], 99, field, () => undefined);
        const p = play(current) as Extract<Prompt, { kind: "hideTiebreak" }>;
        expect(p.kind).toBe("hideTiebreak");
        expect(p.secret).toBe(true);
    });

    it("online, the waiting screen doesn't say who's still playing", () => {
        const { c, current } = setup([0, 1]);
        c.state.week.secretHoh = true;
        c.state.step = Step.Hoh;
        c.net = { wrapPrompt: (p: Prompt) => p, dropPersonal: () => undefined };
        c.settleTie("Head of Household Competition", roundComp(() => 5), [0, 1], 99, field, () => undefined);
        const waiting = current() as Extract<Prompt, { kind: "waiting" }>;
        expect(waiting.kind).toBe("waiting");
        expect(waiting.secret).toBe(true);
        expect(waiting.waitingOn).toEqual([]);
        // the same tie in an ordinary week names them
        const open = setup([0, 1]);
        open.c.net = { wrapPrompt: (p: Prompt) => p, dropPersonal: () => undefined };
        open.c.settleTie("Head of Household Competition", roundComp(() => 5), [0, 1], 99, field, () => undefined);
        const named = open.current() as Extract<Prompt, { kind: "waiting" }>;
        expect(named.secret).toBeUndefined();
        expect(named.waitingOn).toEqual([0, 1]);
    });
});

describe("rounds played together, online", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const face = (id: number) => ({ id, name: `HG${id}`, imageURL: "" });
    const stage = (theirPicks: number[]): StageInfo => ({
        comp: roundComp(() => 0),
        ctx: { seed: 1, gameState: newGame(4), history: [], participants: [] },
        human: face(0),
        mine: () => ({ picks: [1, 1] }),
        opponents: [],
        playing: [{ hg: face(1), score: null, picks: theirPicks }],
    });

    it("the next round waits for the other players to finish this one, and not for ever", () => {
        const div = document.createElement("div");
        document.body.appendChild(div);
        let next = 0;
        const draw = (picks: number[]) =>
            act(() => {
                ReactDOM.render(
                    <StageContext.Provider value={stage(picks)}>
                        <NextRoundButton n={2} onNext={() => next++} label="Next question" />
                    </StageContext.Provider>,
                    div
                );
            });
        draw([1]); // they're still on round 2
        expect(div.textContent).toContain("Waiting for HG1 to finish the round");
        expect(div.textContent).not.toContain("Go on without them");
        act(() => {
            jest.advanceTimersByTime(ROUND_WAIT_MS + 10);
        });
        expect(div.textContent).toContain("Go on without them");
        draw([1, 0]); // they've finished it
        expect(div.textContent).toContain("Next question");
        expect(div.textContent).not.toContain("Waiting");
        act(() => {
            (div.querySelector("button") as HTMLButtonElement).click();
        });
        expect(next).toBe(1);
        ReactDOM.unmountComponentAtNode(div);
        div.remove();
    });
});
