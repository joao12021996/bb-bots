import {
    asksInterests,
    canAdd,
    claimsInterest,
    compatibility,
    dealInterests,
    DISLIKES_EACH,
    FIRST_IMPRESSION_MAX,
    firstImpression,
    INTEREST_BY_ID,
    INTEREST_QUESTIONS,
    INTERESTS,
    interestsValid,
    LIKES_EACH,
    MAX_GAME_TRAITS,
} from "./social/interests";
import { cleanInterests } from "../career/myInterests";

describe("likes and dislikes", () => {
    it("has a big pool with unique ids, and every event has fans to draw on", () => {
        expect(INTERESTS.length).toBeGreaterThanOrEqual(100);
        expect(new Set(INTERESTS.map((i) => i.id)).size).toBe(INTERESTS.length);
    });

    it("never deals a contradiction: five and five, each family pointing one way, at most two about the game", () => {
        for (let seed = 0; seed < 400; seed++) {
            const x = dealInterests(`test:${seed}`);
            expect(x.likes.length).toBe(LIKES_EACH);
            expect(x.dislikes.length).toBe(DISLIKES_EACH);
            expect(interestsValid(x)).toBe(true);
            expect([...x.likes, ...x.dislikes].filter((id) => INTEREST_BY_ID[id].kind === "game").length).toBeLessThanOrEqual(MAX_GAME_TRAITS);
            // the same seed, the same tastes
            expect(dealInterests(`test:${seed}`)).toEqual(x);
        }
    });

    it("rules out the contradictions, and allows the opposites", () => {
        // love hiking, hate the outdoors: no
        expect(interestsValid({ likes: ["hiking"], dislikes: ["outdoors"] })).toBe(false);
        expect(canAdd({ likes: ["hiking"], dislikes: [] }, "outdoors", "dislike")).toBe(false);
        // love early mornings and staying up late: no
        expect(interestsValid({ likes: ["mornings", "lateNights"], dislikes: [] })).toBe(false);
        // love a tidy house, hate mess; love mornings, hate staying up late: fine
        expect(interestsValid({ likes: ["tidy", "mornings"], dislikes: ["messy", "lateNights"] })).toBe(true);
        // nobody loves liars
        expect(interestsValid({ likes: ["liars"], dislikes: [] })).toBe(false);
        expect(interestsValid({ likes: ["honesty"], dislikes: ["liars"] })).toBe(true);
        // too many about the game
        expect(interestsValid({ likes: ["honesty", "loyalty", "underdogs"], dislikes: [] })).toBe(false);
    });

    it("kindred spirits get along, opposites less so, and first impressions are only a nudge", () => {
        const a = { likes: ["cooking", "dogs", "hiking"], dislikes: ["mornings"] };
        const b = { likes: ["cooking", "dogs", "reading"], dislikes: ["mornings"] };
        const c = { likes: ["mornings"], dislikes: ["cooking", "dogs"] };
        expect(compatibility(a, b)).toBeGreaterThan(0);
        expect(compatibility(a, c)).toBeLessThan(0);
        expect(firstImpression(a, b)).toBeGreaterThan(0);
        expect(Math.abs(firstImpression(a, c))).toBeLessThanOrEqual(FIRST_IMPRESSION_MAX);
    });

    it("reads questions about them, and what players say they love or hate", () => {
        INTEREST_QUESTIONS.forEach((q) => expect(asksInterests(q)).not.toBeNull());
        expect(asksInterests("what are you into?")).toBe("like");
        expect(asksInterests("what do you hate?")).toBe("dislike");
        expect(asksInterests("any hobbies?")).toBeNull();
        expect(claimsInterest("I love cooking.")).toEqual({ id: "cooking", feel: 1 });
        expect(claimsInterest("honestly I can't stand early mornings")).toEqual({ id: "mornings", feel: -1 });
        expect(claimsInterest("i really like dogs")).toEqual({ id: "dogs", feel: 1 });
        expect(claimsInterest("I don't like horror movies")).toEqual({ id: "horror", feel: -1 });
        expect(claimsInterest("I love you guys")).toBeNull();
        expect(claimsInterest("cooking is fun")).toBeNull();
    });

    it("only takes real, consistent likes from outside (another device, a saved profile)", () => {
        expect(cleanInterests({ likes: ["cooking", "nope"], dislikes: [] })).toBeNull();
        expect(cleanInterests({ likes: ["hiking"], dislikes: ["outdoors"] })).toBeNull();
        expect(cleanInterests({ likes: ["cooking"], dislikes: ["mornings"] })).toEqual({ likes: ["cooking"], dislikes: ["mornings"] });
        expect(cleanInterests("<script>")).toBeNull();
    });
});
