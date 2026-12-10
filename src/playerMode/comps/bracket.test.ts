import { Bracket, roundLine } from "./bracket";

const names: { [id: number]: string } = { 1: "A", 2: "B", 3: "C", 4: "D", 5: "E" };
const name = (id: number) => names[id];

describe("bracket", () => {
    it("five players: A vs B, C vs D, E has a bye and plays first in the next round", () => {
        const b = new Bracket([1, 2, 3, 4, 5]);
        const first = b.next()!;
        expect(first.pair).toEqual([1, 2]);
        expect(roundLine(first.roundStart!, name)).toBe(
            "🏁 Round 1: A vs B, C vs D. E has a bye: through to the next round, and plays first in it."
        );
        expect(b.status(5)).toBe("bye");
        b.won(1);
        expect(b.status(1)).toBe("through");
        const second = b.next()!;
        expect(second.pair).toEqual([3, 4]);
        expect(second.roundStart).toBeUndefined();
        b.won(4);
        // round 2: E plays first, against A; D has the bye
        const third = b.next()!;
        expect(third.pair).toEqual([5, 1]);
        expect(roundLine(third.roundStart!, name)).toBe("🏁 Round 2: E vs A. D has a bye: through to the next round, and plays first in it.");
        b.won(5);
        const final = b.next()!;
        expect(final.pair).toEqual([4, 5]);
        expect(roundLine(final.roundStart!, name)).toBe("🏁 The final: D vs E.");
        b.won(4);
        expect(b.next()).toBeNull();
    });

    it("nobody plays twice before everyone has played once", () => {
        for (let n = 2; n <= 12; n++) {
            const b = new Bracket(Array.from({ length: n }, (_, i) => i));
            const played: { [id: number]: number } = {};
            let matches = 0;
            for (let up = b.next(); up; up = b.next()) {
                const [x, y] = up.pair;
                if (b.round === 1) {
                    expect(played[x]).toBeUndefined();
                    expect(played[y]).toBeUndefined();
                }
                played[x] = (played[x] || 0) + 1;
                played[y] = (played[y] || 0) + 1;
                b.won(Math.min(x, y));
                matches++;
            }
            expect(matches).toBe(n - 1); // one match per player out
        }
    });
});
