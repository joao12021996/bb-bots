import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MutableGameState } from "../model";
import { newPlayerSave, PlayerModeController, Prompt, Step } from "./playerModeController";
import { answer, newGame } from "./testing";
import { botConversations } from "./social/houseTalk";
import { createAlliance } from "./social/alliances";
import { ALLIANCE_SUGGESTIONS, readGroupMessage } from "./social/allianceChat";
import { prepareNextWeek } from "../components/episode/episodeFactory";
import { BigBrotherVanilla } from "../components/episode/bigBrotherEpisode";
import { AllianceScreen } from "./ui/allianceScreen";

describe("reading the alliance chat", () => {
    it("understands the suggested questions and the usual asks", () => {
        expect(ALLIANCE_SUGGESTIONS.map((q) => readGroupMessage(q, []).kind)).toEqual(["pick", "targets", "alliances", "vote"]);
        expect(readGroupMessage("who is Sam targeting?", [3]).kind).toBe("targets");
        expect(readGroupMessage("we need to get Sam out", [3])).toEqual({ kind: "pitch", targetId: 3 });
        expect(readGroupMessage("what do you guys think of Sam?", [3]).kind).toBe("opinion");
        expect(readGroupMessage("is Sam working with Alex?", [3, 1]).kind).toBe("alliances");
        expect(readGroupMessage("lol", []).kind).toBe("chat");
    });
});

describe("the alliance group chat", () => {
    // a 10-houseguest season at alliance time, the player in "Trio" with HG3 and HG4, and HG6 and HG7 working together
    const atAllianceTime = (seed = 1) => {
        const controller = new PlayerModeController(newPlayerSave(prepareNextWeek(newGame(10), BigBrotherVanilla), [0]));
        let prompt: Prompt | null = null;
        controller.prompt$.subscribe((p) => (prompt = p));
        controller.state.seed = seed;
        const gs = new MutableGameState(controller.gameState);
        const trio = createAlliance(gs, controller.book, [0, 3, 4], "Trio");
        createAlliance(gs, controller.book, [6, 7], "Pair");
        controller.state.week.hohId = 3;
        controller.state.step = Step.AllianceHoh;
        (controller as any).run();
        const p = prompt as any;
        if (p.kind === "handoff") p.next();
        expect((prompt as any).kind).toBe("alliance");
        return { controller, trio };
    };

    it("is free, the bots open with a plan, answer questions, and talk among themselves", () => {
        const { controller, trio } = atAllianceTime();
        const actions = controller.state.actionsLeft;
        const opened = controller.allianceChat(trio.id, "");
        expect(opened[0].fromId).toBe(-1);
        expect(opened.some((l) => l.fromId === 3 || l.fromId === 4)).toBe(true);
        // opening again in the same block doesn't repeat the banter
        expect(controller.allianceChat(trio.id, "")).toEqual([]);
        // bots answer who should go, and the HoH is never named (they can't be nominated)
        const pick = controller.allianceChat(trio.id, "Who should we go after?");
        expect(pick[0]).toMatchObject({ fromId: 0 });
        expect(pick.slice(1).every((l) => l.fromId === 3 || l.fromId === 4)).toBe(true);
        expect(pick.length).toBeGreaterThanOrEqual(2);
        // ask as much as you like
        for (let i = 0; i < 20; i++) controller.allianceChat(trio.id, "lol same");
        expect(controller.state.actionsLeft).toBe(actions);
        expect(controller.allianceChatLines(trio.id).length).toBeLessThanOrEqual(80);
        // no undefined names or gendered pronouns anywhere
        controller.allianceChatLines(trio.id).forEach((l) => {
            expect(l.text).not.toMatch(/undefined|\bhe\b|\bshe\b|\bhis\b|\bher\b/i);
        });
        // the card renders the chat
        const html = renderToStaticMarkup(<AllianceScreen controller={controller} blockName="Before nominations" />);
        expect(html).toContain("Message Trio");
        expect(html).toContain("Who should we go after?");
    });

    it("bots share what they know about other alliances, and it goes in the player's notes", () => {
        let found = false;
        for (let seed = 1; seed <= 12 && !found; seed++) {
            const { controller, trio } = atAllianceTime(seed);
            controller.allianceChat(trio.id, "What other alliances are out there?");
            const said = controller.allianceChatLines(trio.id).map((l) => l.text).join(" ");
            if (/HG6/.test(said) && /HG7/.test(said)) {
                found = true;
                // what they said goes in the player's notes on the people it's about
                const notes = (controller.state.dossier || {})[0] || {};
                expect((notes[6] || []).length + (notes[7] || []).length).toBeGreaterThan(0);
            }
        }
        expect(found).toBe(true);
    });

    it("a pitch can win allies over (once per bot a block); pitching one of your own is called out", () => {
        let convinced = 0;
        for (let seed = 1; seed <= 12; seed++) {
            const { controller, trio } = atAllianceTime(seed);
            const before = controller.player(4).relationships[8];
            const lines = controller.allianceChat(trio.id, "We need to get HG8 out.");
            if (lines.some((l) => l.fromId === 4 && /HG8/.test(l.text)) && controller.player(4).relationships[8] < before) {
                convinced++;
            }
            // asked again: nobody who already heard it answers twice
            const again = controller.allianceChat(trio.id, "Seriously, HG8 has to go.");
            expect(again.filter((l) => l.fromId === 4).length).toBeLessThanOrEqual(1);
            const own = controller.allianceChat(trio.id, "Honestly we should get HG4 out.");
            expect(own.some((l) => /one of us|in this alliance|our own/.test(l.text))).toBe(true);
        }
        expect(convinced).toBeGreaterThan(0);
    });

    it("only alliance members can use it, and only at alliance time", () => {
        const { controller, trio } = atAllianceTime();
        const pair = controller.book.alliances.find((a) => a.name === "Pair")!;
        expect(controller.allianceChat(pair.id, "hi")).toEqual([]);
        controller.state.step = Step.SocialMorning;
        expect(controller.allianceChat(trio.id, "hi")).toEqual([]);
    });
});

describe("bots talking to each other", () => {
    const house = () => {
        const gs = new MutableGameState(newGame(6));
        gs.houseguests.forEach((a) => gs.houseguests.forEach((b) => a.id !== b.id && (a.relationships[b.id] = 0)));
        return gs;
    };
    const set = (gs: MutableGameState, a: number, b: number, v: number) => (gs.houseguests[a].relationships[b] = v);
    // only HG1 and HG2 are bots who can talk: everyone else is a "player"
    const talk = (gs: MutableGameState, seed = 0.4) => botConversations(gs, [0, 3, 4, 5], 1, 3, () => seed)[0];

    it("friends bond, enemies clash, and a scheme moves the listener against the target", () => {
        let gs = house();
        set(gs, 1, 2, 0.6);
        set(gs, 2, 1, 0.6);
        gs.houseguests[1].hitList = [];
        const bond = talk(gs);
        expect(bond.kind).toBe("bond");
        expect(gs.houseguests[1].relationships[2]).toBeGreaterThan(0.6);

        gs = house();
        set(gs, 1, 2, -0.5);
        set(gs, 2, 1, -0.5);
        const clash = talk(gs);
        expect(clash.kind).toBe("tension");
        expect(gs.houseguests[1].relationships[2]).toBeLessThan(-0.5);

        gs = house();
        set(gs, 1, 2, 0.3);
        gs.houseguests[1].hitList = [{ id: 4, hits: 1 } as any];
        set(gs, 2, 4, -0.2);
        const scheme = talk(gs, 0.1);
        expect(scheme).toMatchObject({ kind: "scheme", aboutId: 4, agreed: true });
        expect(scheme.lines[0].text).toContain("HG4");
        expect(gs.houseguests[2].relationships[4]).toBeLessThan(-0.2);

        // the listener is close to the target: they won't hear it
        gs = house();
        set(gs, 1, 2, 0.3);
        gs.houseguests[1].hitList = [{ id: 4, hits: 1 } as any];
        set(gs, 2, 4, 0.6);
        expect(talk(gs, 0.1)).toMatchObject({ kind: "scheme", agreed: false });

        // gossip: talking about someone else (here, someone HG1 can't stand), and it rubs off on the listener
        gs = house();
        gs.houseguests[1].hitList = [];
        set(gs, 1, 4, -0.8);
        const gossip = talk(gs);
        expect(gossip).toMatchObject({ kind: "gossip", aboutId: 4, good: false, agreed: true });
        expect(gossip.lines[0].text).toContain("HG4");
        expect(gs.houseguests[2].relationships[4]).toBeLessThan(0);
    });

    it("in a season, players overhear some of it (and schemes go in their notes), with no gendered pronouns", () => {
        const controller = new PlayerModeController(newPlayerSave(newGame(10), [0]));
        let prompt: Prompt | null = null;
        controller.prompt$.subscribe((p) => (prompt = p));
        controller.start();
        let heard = 0;
        let guard = 0;
        while (guard++ < 6000) {
            const p = prompt as Prompt | null;
            if (!p || p.kind === "gameOver") break;
            if (p.kind === "social" && controller.socialActor.id === 0) heard += controller.overheardTalk(0).length;
            answer(controller, p, "random", "random");
        }
        const talks = controller.state.houseTalk || [];
        expect(talks.length).toBeGreaterThan(5);
        expect(heard).toBeGreaterThan(0);
        expect(new Set(talks.map((t) => t.kind)).size).toBeGreaterThan(3);
        expect(talks.some((t) => t.kind === "gossip")).toBe(true);
        talks.forEach((t) => t.lines.forEach((l) => expect(l.text).not.toMatch(/undefined|\{t\}|\bhe\b|\bshe\b|\bhis\b|\bher\b/i)));
    });
});
