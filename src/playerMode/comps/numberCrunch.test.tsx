import "../../model"; // (loaded first, as the app does)
import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { GameState } from "../../model";
import { ALL_COMPS } from ".";
import { applyOp, CRUNCH_ROUNDS, crunchDistance, crunchRounds, crunchScore, NumberCrunchComp, showMade, solveBoard } from "./numberCrunch";
import { seededRand } from "./random";

// "(50 + 4) × 6 − 1" worked out
// eslint-disable-next-line no-new-func
const evaluate = (way: string) => Function(`return ${way.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-")}`)() as number;

describe("Number Crunch", () => {
    it("only allows whole answers above zero", () => {
        expect(applyOp(7, "−", 7)).toBeNull();
        expect(applyOp(3, "−", 7)).toBeNull();
        expect(applyOp(7, "÷", 2)).toBeNull();
        expect(applyOp(8, "÷", 2)).toBe(4);
        expect(applyOp(25, "×", 4)).toBe(100);
    });

    it("finds what a board can make, each number at most once, with a way that works", () => {
        const made = solveBoard([100, 25, 1, 2, 3, 4]);
        expect(made.has(125)).toBe(true);
        expect(made.has(100 * 25 * 4 * 3 * 2)).toBe(false); // too big to bother with
        [125, 101, 999, 777, 2].filter((v) => made.has(v)).forEach((v) => expect(evaluate(showMade(made.get(v)!))).toBe(v));
        expect(made.has(200)).toBe(true); // (but 100 × 2 can)
        expect(solveBoard([100, 1]).has(200)).toBe(false);
    });

    it("deals the same targets from the same seed, three-digit and always reachable exactly", () => {
        const a = crunchRounds(seededRand(42));
        expect(crunchRounds(seededRand(42))).toEqual(a);
        expect(a).toHaveLength(CRUNCH_ROUNDS);
        a.forEach((r) => {
            expect(r.target).toBeGreaterThanOrEqual(101);
            expect(r.target).toBeLessThanOrEqual(999);
            expect(r.numbers.slice(0, 2).every((n) => [25, 50, 75, 100].includes(n))).toBe(true);
            expect(r.numbers.slice(2).every((n) => n >= 1 && n <= 9)).toBe(true);
            expect(r.reachable[0]).toBe(0);
            expect(evaluate(r.way)).toBe(r.target);
        });
    });

    it("scores the distance first and the time after", () => {
        expect(crunchScore(0, 90)).toBeGreaterThan(crunchScore(1, 10));
        expect(crunchScore(2, 30)).toBeGreaterThan(crunchScore(2, 31));
        expect(crunchDistance(crunchScore(7, 120.4))).toBe(7);
        expect(NumberCrunchComp.format(crunchScore(0, 63.4))).toBe("every target hit (63.4s)");
        expect(NumberCrunchComp.format(crunchScore(12, 135))).toBe("12 off in total (135.0s)");
    });

    it("has better bots get closer", () => {
        const avg = (skill: number) => {
            let sum = 0;
            for (let i = 0; i < 40; i++) sum += NumberCrunchComp.simulate({ seed: 7 + (i % 3), gameState: null as any, history: [], participants: [] }, skill, seededRand(i)).score;
            return sum / 40;
        };
        expect(avg(0.9)).toBeGreaterThan(avg(0.2));
        expect(NumberCrunchComp.botScore(0.9, null as any)).toBeGreaterThan(NumberCrunchComp.botScore(0.2, null as any));
    });

    it("solves a board quickly", () => {
        const t = Date.now();
        for (let i = 0; i < 5; i++) crunchRounds(seededRand(1000 + i));
        expect((Date.now() - t) / 5).toBeLessThan(1500);
    });

    it("is in the weekly rotation, as a Brains comp", () => {
        expect(ALL_COMPS).toContain(NumberCrunchComp);
        expect(require("./compTypes").compStat(NumberCrunchComp)).toBe("brains");
    });

    it("plays: two numbers become their answer, undo puts them back and a bad sum is refused", () => {
        const gs = new GameState({ players: Array.from({ length: 4 }, (_, i) => ({ name: `HG${i}`, imageURL: "" })), jury: 3 });
        const rounds = crunchRounds(seededRand(5));
        const reported: number[] = [];
        const container = document.createElement("div");
        document.body.appendChild(container);
        const Component = NumberCrunchComp.Component;
        act(() => {
            ReactDOM.render(
                <Component
                    participants={gs.houseguests}
                    human={gs.houseguests[0]}
                    gameState={gs}
                    history={[]}
                    rand={seededRand(5)}
                    opponents={[]}
                    report={(s) => reported.push(s)}
                    finish={(s) => reported.push(s)}
                />,
                container
            );
        });
        const tiles = () => Array.from(container.querySelectorAll("button.is-medium")).filter((b) => !["+", "−", "×", "÷"].includes(b.getAttribute("aria-label") || ""));
        const click = (el: Element) => act(() => (el as HTMLButtonElement).click());
        const op = (o: string) => click(container.querySelector(`button[aria-label="${o}"]`)!);
        expect(container.textContent).toContain(`${rounds[0].target}`);
        expect(tiles().map((b) => Number(b.textContent))).toEqual(rounds[0].numbers);
        const [a, b] = rounds[0].numbers;
        click(tiles()[0]);
        op("+");
        click(tiles()[1]);
        expect(tiles().map((x) => Number(x.textContent))).toEqual([...rounds[0].numbers.slice(2), a + b]);
        click(Array.from(container.querySelectorAll("button")).find((x) => x.textContent!.includes("Undo"))!);
        expect(tiles().map((x) => Number(x.textContent))).toEqual(rounds[0].numbers);
        // the smaller big number take away the bigger: not allowed
        const lo = Math.min(a, b) === a ? 0 : 1;
        click(tiles()[lo]);
        op("−");
        click(tiles()[1 - lo]);
        expect(container.textContent).toContain("above zero");
        expect(tiles()).toHaveLength(6);
        expect(reported.length).toBeGreaterThan(0);
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
    });
});
