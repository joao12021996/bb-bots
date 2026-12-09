import { GameState, MutableGameState, PlayerProfile } from "../model";
import { newPlayerSave, PlayerModeController, Prompt } from "./playerModeController";
import { answer, newGame } from "./testing";
import { FIRST_IMPRESSION_MAX, interestsValid } from "./social/interests";
import { writeStory } from "../career/seasonStory";
import { decodeSeason, encodeSeason } from "../career/seasonShare";

function atSocial(seed = 1, profiles?: PlayerProfile[]) {
    const cast: PlayerProfile[] = profiles || Array.from({ length: 8 }, (_, i) => ({ name: `HG${i}`, imageURL: "", social: 8 }));
    const save = newPlayerSave(new GameState({ players: cast, jury: 3 }), [0], undefined, undefined, { seed });
    const controller = new PlayerModeController(save);
    let prompt: Prompt | null = null;
    controller.prompt$.subscribe((p) => (prompt = p));
    controller.start();
    if ((prompt as any).kind === "scene") controller.continue();
    expect((prompt as any).kind).toBe("social");
    return controller;
}

describe("likes and dislikes in a season", () => {
    it("everyone has some from day one, and first impressions are a small, two-way nudge", () => {
        const save = newPlayerSave(newGame(12), [0], undefined, undefined, { seed: 7 });
        const gs = save.gameState;
        gs.houseguests.forEach((hg) => expect(interestsValid(save.interests![hg.id])).toBe(true));
        let moved = 0;
        gs.houseguests.forEach((a) =>
            gs.houseguests.forEach((b) => {
                if (a.id === b.id) return;
                const r = a.relationships[b.id];
                expect(Math.abs(r)).toBeLessThanOrEqual(FIRST_IMPRESSION_MAX + 1e-9);
                expect(r).toBeCloseTo(b.relationships[a.id], 9);
                if (r !== 0) moved++;
            })
        );
        expect(moved).toBeGreaterThan(0);
    });

    it("a player's own likes and dislikes are used", () => {
        const cast: PlayerProfile[] = Array.from({ length: 8 }, (_, i) => ({ name: `HG${i}`, imageURL: "" }));
        (cast[0] as any).likes = ["cooking", "dogs"];
        (cast[0] as any).dislikes = ["mornings"];
        const save = newPlayerSave(new GameState({ players: cast, jury: 3 }), [0], undefined, undefined, { seed: 3 });
        expect(save.interests![0]).toEqual({ likes: ["cooking", "dogs"], dislikes: ["mornings"] });
        // something that contradicts itself is ignored: they get dealt some instead
        (cast[0] as any).likes = ["hiking"];
        (cast[0] as any).dislikes = ["outdoors"];
        const other = newPlayerSave(new GameState({ players: cast, jury: 3 }), [0], undefined, undefined, { seed: 3 });
        expect(other.interests![0].likes).not.toEqual(["hiking"]);
        expect(interestsValid(other.interests![0])).toBe(true);
    });

    it("ask a bot what they're into, and it goes in your notes; something in common brings you closer, once a week", () => {
        const c = atSocial();
        const asked = c.talkToBot(1, "What are you into?")!;
        expect(asked.lines[1].who).toBe("bot");
        const known = c.knownInterestsOf(0, 1);
        expect(known.likes.length).toBe(1);
        expect(asked.lines[1].text.toLowerCase()).toContain(require("./social/interests").interestName(known.likes[0]).toLowerCase());
        expect(JSON.stringify(c.state.dossier![0][1])).toContain("Loves");
        // say you love it too
        const like = known.likes[0];
        const before = c.player(1).relationships[0];
        c.talkToBot(1, `I love ${require("./social/interests").interestName(like)}.`);
        const after = c.player(1).relationships[0];
        expect(after).toBeGreaterThan(before);
        c.talkToBot(1, `I love ${require("./social/interests").interestName(like)}.`);
        expect(c.player(1).relationships[0]).toBeCloseTo(after, 9);
        // recorded: and whether it was true
        const claim = c.state.interestClaims!.find((x) => x.botId === 1 && x.id === like)!;
        expect(claim.lie).toBe(!c.interestsOf(0).likes.includes(like));
    });

    it("tell two close houseguests opposite things, and they work it out", () => {
        let caught = 0;
        for (let seed = 1; seed <= 10; seed++) {
            const c = atSocial(seed);
            c.player(1).relationships[2] = 0.6;
            c.player(2).relationships[1] = 0.6;
            c.state.interestClaims = [
                { playerId: 0, botId: 1, id: "cooking", feel: 1, week: 1, lie: true },
                { playerId: 0, botId: 2, id: "cooking", feel: -1, week: 1, lie: false },
            ];
            const gs = new MutableGameState(c.gameState);
            (c as any).checkInterestLies(gs);
            if (c.state.interestClaims.every((x) => x.caught)) {
                caught++;
                expect(c.state.news[0].join(" ")).toContain("cooking");
            }
        }
        expect(caught).toBeGreaterThan(0);
    });

    it("a house event: fans bond, you learn who's into it, and saying you love it then skipping it gets noticed", () => {
        const c = atSocial(5);
        c.interestsOf(1).likes.splice(0, 1, "cooking");
        c.interestsOf(2).likes.splice(0, 1, "baking");
        c.state.houseEvent = { id: "cooking", round: (c.state.talkRound || 0) + 1, week: 1, joined: {} };
        expect(c.houseEventNow()).toBeDefined();
        c.joinHouseEvent(false);
        c.state.interestClaims = [{ playerId: 0, botId: 1, id: "cooking", feel: 1, week: 1, lie: true }];
        c.state.talkRound = (c.state.talkRound || 0) + 1;
        const gs = new MutableGameState(c.gameState);
        (c as any).resolveHouseEvent(gs);
        expect(c.state.houseEvent!.done).toBe(true);
        expect(c.feedLines().map((l) => l.text).join(" ")).toContain("Cooking Night");
        expect((c.state.moments || []).some((m) => m.text.includes("Cooking Night"))).toBe(true);
        // HG1 (a fan) almost always goes: if so, the skipped promise is noticed
        if (c.state.interestClaims![0].caught) expect(c.state.news[0].join(" ")).toContain("skipped Cooking Night");
    });

    it("over a season: bots talk about what they're into, bonds make the story, and nothing reads wrong", () => {
        const controller = new PlayerModeController(newPlayerSave(newGame(10), [0], undefined, undefined, { seed: 11 }));
        let prompt: Prompt | null = null;
        controller.prompt$.subscribe((p) => (prompt = p));
        controller.start();
        let guard = 0;
        while (guard++ < 6000) {
            const p = prompt as Prompt | null;
            if (!p || p.kind === "gameOver") break;
            answer(controller, p, "random", "random");
        }
        const talks = controller.state.houseTalk || [];
        expect(talks.some((t) => t.kind === "interest")).toBe(true);
        talks.forEach((t) => t.lines.forEach((l) => expect(l.text).not.toMatch(/undefined|\{x\}|\{X\}/)));
        const moments = controller.state.moments || [];
        expect(moments.some((m) => m.text.includes("bonded over"))).toBe(true);
        // into the story, through a link
        const season = decodeSeason(encodeSeason((controller as any).sharedSeason()))!;
        expect(season.story!.moments!.length).toBe(moments.length);
        const story = writeStory(season);
        expect(story.chapters.map((ch) => ch.paragraphs.join(" ")).join(" ")).toContain("bonded over");
    });
});
