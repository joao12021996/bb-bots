import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { GameState } from "../../model";
import { ALL_COMPS } from ".";
import { beatPoints, MISSING_ROUNDS, missingRounds, RhythmTapComp, rhythmBeats, WhosMissingComp } from "./freshComps";
import { seededRand } from "./random";

const gs = new GameState({ players: Array.from({ length: 12 }, (_, i) => ({ name: `HG${i}`, imageURL: "" })), jury: 5 });
const ctx = (seed: number) => ({ seed, gameState: gs, history: [], participants: gs.houseguests.slice(0, 6) });
const average = (comp: typeof WhosMissingComp, skill: number) =>
    Array.from({ length: 60 }, (_, i) => comp.simulate(ctx(i + 1), skill, seededRand(1000 + i)).score).reduce((a, b) => a + b, 0) / 60;

describe("Who's Missing? and Rhythm Tap", () => {
    it("are in the weekly rotation, and fit their time limits", () => {
        expect(ALL_COMPS).toContain(WhosMissingComp);
        expect(ALL_COMPS).toContain(RhythmTapComp);
        const beats = rhythmBeats(seededRand(3)).times;
        expect(beats[beats.length - 1] + 1).toBeLessThan(RhythmTapComp.maxSeconds);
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
            if (i > 0) expect(r.lookMs).toBeLessThanOrEqual(a[i - 1].lookMs);
        });
        expect(a[MISSING_ROUNDS - 1].lineup.length).toBeGreaterThan(a[0].lineup.length);
    });

    it("better bots do better at both", () => {
        expect(average(WhosMissingComp, 0.9)).toBeGreaterThan(average(WhosMissingComp, 0.1) + 1);
        expect(average(RhythmTapComp, 0.9)).toBeGreaterThan(average(RhythmTapComp, 0.1) + 10);
        const r = WhosMissingComp.simulate(ctx(5), 0.5, seededRand(5));
        expect(WhosMissingComp.progress!(r, MISSING_ROUNDS, ctx(5))).toBe(r.score);
    });

    it("Rhythm Tap: right on the beat scores full marks, a quarter second off nothing", () => {
        expect(beatPoints(0)).toBe(100);
        expect(beatPoints(0.05)).toBe(80);
        expect(beatPoints(-0.25)).toBe(0);
        const { times, shown } = rhythmBeats(seededRand(9));
        expect(shown.filter(Boolean).length).toBeLessThan(times.length / 2);
        times.forEach((t, i) => i > 0 && expect(t).toBeGreaterThan(times[i - 1]));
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
