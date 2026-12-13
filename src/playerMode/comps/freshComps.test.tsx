import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { GameState } from "../../model";
import { ALL_COMPS } from ".";
import { MISSING_ROUNDS, missingRounds, RHYTHM_LENGTHS, RHYTHM_MISS, rhythmOff, rhythmPatterns, RhythmTapComp, WhosMissingComp } from "./freshComps";
import { seededRand } from "./random";

const gs = new GameState({ players: Array.from({ length: 12 }, (_, i) => ({ name: `HG${i}`, imageURL: "" })), jury: 5 });
const ctx = (seed: number) => ({ seed, gameState: gs, history: [], participants: gs.houseguests.slice(0, 6) });
const average = (comp: typeof WhosMissingComp, skill: number) =>
    Array.from({ length: 60 }, (_, i) => comp.simulate(ctx(i + 1), skill, seededRand(1000 + i)).score).reduce((a, b) => a + b, 0) / 60;

describe("Who's Missing? and Rhythm Tap", () => {
    it("are in the weekly rotation, and fit their time limits", () => {
        expect(ALL_COMPS).toContain(WhosMissingComp);
        expect(ALL_COMPS).toContain(RhythmTapComp);
        const longest = rhythmPatterns(seededRand(3)).reduce((sum, gaps) => sum + 2 * gaps.reduce((a, b) => a + b, 0) + 3, 0);
        expect(longest).toBeLessThan(RhythmTapComp.maxSeconds);
        expect(WhosMissingComp.available!(gs, [])).toBe(true);
        expect(WhosMissingComp.available!(new GameState({ players: Array.from({ length: 6 }, (_, i) => ({ name: `HG${i}`, imageURL: "" })), jury: 3 }), [])).toBe(false);
    });

    it("Who's Missing?: the same rounds for the same seed; the missing one is in the line-up and the options, the decoys aren't", () => {
        const a = missingRounds(seededRand(7), gs.houseguests);
        expect(missingRounds(seededRand(7), gs.houseguests)).toEqual(a);
        expect(a.length).toBe(MISSING_ROUNDS);
        a.forEach((r, i) => {
            expect(r.lineup).toContain(r.missing);
            expect(r.options).toContain(r.missing);
            expect(r.options.length).toBe(4);
            r.options.filter((id) => id !== r.missing).forEach((id) => expect(r.lineup).not.toContain(id));
            expect(r.lookMs).toBe(5000); // every round the same
        });
        expect(a[MISSING_ROUNDS - 1].lineup.length).toBeGreaterThan(a[0].lineup.length);
    });

    it("better bots do better at both", () => {
        expect(average(WhosMissingComp, 0.9)).toBeGreaterThan(average(WhosMissingComp, 0.1) + 1);
        expect(average(RhythmTapComp, 0.9)).toBeGreaterThan(average(RhythmTapComp, 0.1) + 10);
        const r = WhosMissingComp.simulate(ctx(5), 0.5, seededRand(5));
        expect(WhosMissingComp.progress!(r, MISSING_ROUNDS, ctx(5))).toBe(r.score);
    });

    it("Rhythm Tap: uneven rhythms, each longer than the last, the same for the same seed", () => {
        const rounds = rhythmPatterns(seededRand(9));
        expect(rhythmPatterns(seededRand(9))).toEqual(rounds);
        expect(rounds.map((gaps) => gaps.length + 1)).toEqual(RHYTHM_LENGTHS);
        rounds.forEach((gaps) => {
            expect(new Set(gaps).size).toBeGreaterThan(1);
            gaps.forEach((g) => expect(g).toBeGreaterThanOrEqual(0.25));
        });
    });

    it("Rhythm Tap: every tap restarts the clock, so only the gaps count", () => {
        const gaps = [1, 0.5, 1];
        expect(rhythmOff(gaps, [10, 11, 11.5, 12.5])).toBe(0); // starting whenever you like
        expect(rhythmOff(gaps, [0, 0.9, 1.4, 2.4])).toBeCloseTo(0.1); // one gap short: only that gap costs
        expect(rhythmOff(gaps, [0, 1.1, 1.6, 2.6])).toBeCloseTo(0.1); // a slow gap costs as much as a fast one
        expect(rhythmOff(gaps, [0, 1])).toBeCloseTo(2 * RHYTHM_MISS); // gaps never tapped
        expect(rhythmOff(gaps, [0, 5, 5.5, 6.5])).toBeCloseTo(RHYTHM_MISS); // no gap costs more than a miss
        expect(rhythmOff(gaps, [])).toBe(3 * RHYTHM_MISS);
        expect(RhythmTapComp.format(-840)).toBe("0.84s off the beat");
    });

    it("Who's Missing?: a player picks, and it counts", () => {
        jest.useFakeTimers();
        let reported = -1;
        const answers: boolean[] = [];
        const div = document.createElement("div");
        document.body.appendChild(div);
        const Comp = WhosMissingComp.Component;
        act(() => {
            ReactDOM.render(
                <Comp
                    participants={gs.houseguests.slice(0, 4)}
                    human={gs.houseguests[0]}
                    gameState={gs}
                    history={[]}
                    rand={seededRand(11)}
                    opponents={[]}
                    report={(s) => (reported = s)}
                    finish={() => undefined}
                    recordAnswer={(_, right) => answers.push(!!right)}
                />,
                div
            );
        });
        const r = missingRounds(seededRand(11), gs.houseguests)[0];
        expect(div.textContent).toContain(`HG${r.missing}`);
        act(() => {
            jest.advanceTimersByTime(r.lookMs + 50);
        });
        expect(div.textContent).toContain("Who's missing?");
        const right = Array.from(div.querySelectorAll("[role=button]")).find((b) => b.getAttribute("aria-label") === `HG${r.missing}`) as HTMLElement;
        act(() => right.click());
        expect(reported).toBe(1);
        expect(answers).toEqual([true]);
        ReactDOM.unmountComponentAtNode(div);
        div.remove();
        jest.useRealTimers();
    });
});
