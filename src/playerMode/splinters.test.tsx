import { GameState, MutableGameState } from "../model";
import { alliancesOf, botSplinters, createAlliance, doubleAgents, emptyBook } from "./social/alliances";
import { setRelationship } from "./social/relationships";
import { seededRand } from "./comps/random";
import { hashcode } from "../utils";

function house(n = 8) {
    return new MutableGameState(new GameState({ players: Array.from({ length: n }, (_, i) => ({ name: `HG${i}`, imageURL: "" })), jury: 0 }));
}

describe("splinter alliances", () => {
    it("close members of a big alliance break off, in secret, to go after a member they don't like", () => {
        let made = 0;
        for (let seed = 0; seed < 80; seed++) {
            const gs = house();
            const book = emptyBook();
            const big = createAlliance(gs, book, [1, 2, 3, 4, 5], "The Big One");
            setRelationship(gs, 1, 2, 0.6);
            setRelationship(gs, 1, 3, 0.6);
            [1, 2, 3].forEach((id) => setRelationship(gs, id, 5, -0.4));
            const lines: string[] = [];
            const out = botSplinters(gs, book, [0], seededRand(hashcode(`sp:${seed}`)), (l) => lines.push(l));
            if (out.length === 0) continue;
            made++;
            const sp = out[0];
            expect(sp.splinterOf).toBe(big.id);
            expect(sp.target).toBe(5);
            expect(sp.memberIds).not.toContain(5);
            expect(sp.memberIds.every((id) => big.memberIds.includes(id))).toBe(true);
            expect(lines[0]).toContain("broke off from The Big One");
        }
        expect(made).toBeGreaterThan(0);
    });

    it("never pulls a player in, and small alliances don't splinter", () => {
        for (let seed = 0; seed < 40; seed++) {
            const gs = house();
            const book = emptyBook();
            createAlliance(gs, book, [0, 1, 2, 3], "Four");
            createAlliance(gs, book, [4, 5, 6], "Three");
            [0, 1, 2, 3, 4, 5, 6].forEach((a) => [0, 1, 2, 3, 4, 5, 6].forEach((b) => a < b && setRelationship(gs, a, b, 0.6)));
            setRelationship(gs, 1, 3, -0.5);
            setRelationship(gs, 2, 3, -0.5);
            botSplinters(gs, book, [0], seededRand(seed)).forEach((sp) => expect(sp.memberIds).not.toContain(0));
            expect(book.alliances.some((a) => a.splinterOf !== undefined && a.memberIds.some((id) => [4, 5, 6].includes(id)))).toBe(false);
        }
    });
});

describe("double agents", () => {
    it("someone in two alliances tips off the one they like better, and sometimes gets caught", () => {
        let leaked = 0;
        let caught = 0;
        for (let seed = 0; seed < 80; seed++) {
            const gs = house();
            const book = emptyBook();
            const a = createAlliance(gs, book, [1, 2, 3], "Alpha");
            const b = createAlliance(gs, book, [1, 4, 5], "Beta");
            a.target = 4; // Alpha is after a member of Beta
            setRelationship(gs, 1, 4, 0.7);
            setRelationship(gs, 1, 5, 0.7);
            setRelationship(gs, 1, 2, 0);
            setRelationship(gs, 1, 3, 0);
            const before = gs.houseguests[4].relationships[2];
            const leaks = doubleAgents(gs, book, [0], seededRand(hashcode(`da:${seed}`)));
            if (leaks.length === 0) continue;
            leaked++;
            expect(leaks[0]).toEqual(expect.objectContaining({ agentId: 1, fromId: a.id, toId: b.id, targetId: 4 }));
            // Beta turns against Alpha
            expect(gs.houseguests[4].relationships[2]).toBeLessThan(before);
            if (leaks[0].exposed) {
                caught++;
                expect(a.memberIds).not.toContain(1);
                expect(alliancesOf(book, 1).map((x) => x.id)).toEqual([b.id]);
            }
        }
        expect(leaked).toBeGreaterThan(5);
        expect(caught).toBeGreaterThan(0);
    });

    it("someone who likes the other side better keeps quiet", () => {
        const gs = house();
        const book = emptyBook();
        const a = createAlliance(gs, book, [1, 2, 3], "Alpha");
        createAlliance(gs, book, [1, 4, 5], "Beta");
        a.target = 4;
        setRelationship(gs, 1, 2, 0.8);
        setRelationship(gs, 1, 3, 0.8);
        setRelationship(gs, 1, 4, -0.3);
        setRelationship(gs, 1, 5, -0.3);
        for (let seed = 0; seed < 30; seed++) expect(doubleAgents(gs, book, [0], seededRand(seed))).toEqual([]);
    });
});
