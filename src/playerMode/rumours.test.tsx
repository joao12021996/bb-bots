import { GameState, MutableGameState } from "../model";
import { passRumours, spreadRumour } from "./social/drama";
import { emptyLedger } from "./social/promises";
import { setRelationship } from "./social/relationships";
import { emptyBook } from "./social/alliances";
import { seededRand } from "./comps/random";
import { hashcode } from "../utils";
import { seedRng } from "./seeding";

// A house where 1, 2, 3 and 4 are friends, everyone's neutral on 5, and player 0 has told 1 a made-up rumour
// that 5 is coming after people, which 1 believed.
function house(seed: number) {
    seedRng(`rumour:${seed}`);
    const gs = new MutableGameState(new GameState({ players: Array.from({ length: 6 }, (_, i) => ({ name: `HG${i}`, imageURL: "" })), jury: 0 }));
    [1, 2, 3, 4].forEach((a) => [1, 2, 3, 4].forEach((b) => a < b && setRelationship(gs, a, b, 0.5)));
    const ledger = emptyLedger();
    spreadRumour(gs, ledger, emptyBook(), 0, 1, 5, "coming");
    const claim = ledger.claims[0];
    claim.believed = [1];
    claim.true = false;
    return { gs, ledger, claim };
}

describe("rumours going around", () => {
    it("believers pass it on to friends, it turns them against whoever it's about, and it's overheard", () => {
        let spread = 0;
        let turned = 0;
        for (let seed = 0; seed < 30; seed++) {
            const { gs, ledger, claim } = house(seed);
            const before = gs.houseguests[3].relationships[5];
            const rand = seededRand(hashcode(`pass:${seed}`));
            const out = passRumours(gs, ledger, [0], gs.phase, rand, () => 2);
            if (out.talks.length > 0) {
                spread++;
                const t = out.talks[0];
                expect(t.aId).toBe(1);
                expect(t.aboutId).toBe(5);
                expect(t.lines[0].text).toContain("HG5");
                expect(claim.told![t.bId]).toBe(1);
                // never passed to whoever it's about, or back to whoever started it
                out.talks.forEach((x) => expect([0, 5]).not.toContain(x.bId));
            }
            if (gs.houseguests[3].relationships[5] < before) turned++;
        }
        expect(spread).toBeGreaterThan(5);
        expect(turned).toBeGreaterThan(0);
    });

    it("once it's going around, whoever it's about traces it: back to who started it, or blames whoever passed it on", () => {
        let caught = 0;
        let blamed = 0;
        for (let seed = 0; seed < 60; seed++) {
            const { gs, ledger, claim } = house(seed);
            claim.believed = [1, 2, 3];
            claim.told = { 1: 0, 2: 1, 3: 2 };
            const rand = seededRand(hashcode(`trace:${seed}`));
            const out = passRumours(gs, ledger, [0], gs.phase, rand, () => 0);
            if (!claim.traced) continue;
            const mine = out.news.find((n) => n.toIds.includes(0))!;
            expect(mine).toBeDefined();
            if (claim.caught) {
                caught++;
                expect(mine.text).toContain("all the way back to you");
                expect(gs.houseguests[5].relationships[0]).toBeLessThan(0);
            } else {
                blamed++;
                expect(mine.text).toMatch(/blames HG[123]/);
            }
        }
        expect(caught).toBeGreaterThan(0);
        expect(blamed).toBeGreaterThan(0);
    });

    it("a rumour nobody believes goes nowhere", () => {
        const { gs, ledger, claim } = house(1);
        claim.believed = [];
        const out = passRumours(gs, ledger, [0], gs.phase, seededRand(1), () => 2);
        expect(out.talks).toEqual([]);
        expect(claim.traced).toBeFalsy();
    });
});
