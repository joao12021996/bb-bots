import { GameState, PlayerProfile } from "../model";
import { newPlayerSave, PlayerModeController, Prompt } from "./playerModeController";
import { answer } from "./testing";

function atSocial(seed = 2) {
    const cast: PlayerProfile[] = Array.from({ length: 8 }, (_, i) => ({ name: `HG${i}`, imageURL: "", social: 8 }));
    const controller = new PlayerModeController(newPlayerSave(new GameState({ players: cast, jury: 3 }), [0], undefined, undefined, { seed }));
    const box: { prompt: Prompt | null } = { prompt: null };
    controller.prompt$.subscribe((p) => (box.prompt = p));
    controller.start();
    if ((box.prompt as any).kind === "scene") controller.continue();
    expect((box.prompt as any).kind).toBe("social");
    return { controller, box };
}

describe("your own diary room", () => {
    it("say it to the cameras, change it, and it takes the place of the diary room's words, in the story too", () => {
        const { controller: c, box } = atSocial();
        const week = c.gameState.phase;
        expect(c.diaryPrompt(0).length).toBeGreaterThan(10);
        expect(c.writeOwnDiary("   First   try.  ")).toBe(true);
        expect(c.ownDiary(0)).toBe("First try.");
        c.writeOwnDiary("I came here to win, and I'm not apologizing for it. " + "x".repeat(400));
        expect(c.ownDiary(0).length).toBeLessThanOrEqual(280);
        expect(c.ownDiary(0)).toMatch(/^I came here to win/);
        expect(c.state.ownDiary!.length).toBe(1); // one a week
        // play on through eviction night
        for (let guard = 0; guard < 3000 && c.state.history.length === 0; guard++) {
            const p = box.prompt;
            if (!p || p.kind === "gameOver") break;
            answer(c, p, "random", "random");
        }
        expect(c.state.history.length).toBeGreaterThan(0);
        const mine = c.diaryOf(week).filter((e) => e.id === 0);
        expect(mine.length).toBe(1);
        expect(mine[0].own).toBe(true);
        expect(mine[0].lines[0]).toMatch(/^I came here to win/);
        expect(c.seasonRecapText()).toContain("I came here to win");
        // a new week: a fresh page
        for (let guard = 0; guard < 3000 && c.gameState.phase === week; guard++) {
            const p = box.prompt;
            if (!p || p.kind === "gameOver") break;
            answer(c, p, "random", "random");
        }
        expect(c.gameState.phase).toBeGreaterThan(week);
        expect(c.ownDiary(0)).toBe("");
    });

    it("an empty entry takes it back", () => {
        const { controller: c } = atSocial(3);
        c.writeOwnDiary("Something");
        expect(c.writeOwnDiary("   ")).toBe(false);
        expect(c.ownDiary(0)).toBe("");
        expect(c.state.ownDiary).toEqual([]);
    });
});
