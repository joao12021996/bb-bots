import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { newPlayerSave, PlayerModeController, Prompt } from "../playerMode/playerModeController";
import { answer, newGame } from "../playerMode/testing";
import { decodeSeason, encodeSeason } from "./seasonShare";
import { writeStory } from "./seasonStory";
import { SeasonStoryView, storyLink } from "./seasonStoryView";

function playedSeason(seed: number) {
    const controller = new PlayerModeController(newPlayerSave(newGame(10), [2]));
    controller.state.seed = seed;
    let prompt: Prompt | null = null;
    controller.prompt$.subscribe((p) => (prompt = p));
    controller.start();
    for (let guard = 0; guard < 5000; guard++) {
        const p = prompt as Prompt | null;
        if (!p || p.kind === "gameOver") break;
        answer(controller, p, "random", "random");
    }
    return controller;
}

describe("the season's story", () => {
    it("tells a whole season from its link: every week, the comps and their scores, the diary room, the finale", () => {
        const controller = playedSeason(4242);
        const shared = controller.sharedSeason();
        // every comp was kept, winner first
        const log = controller.state.compLog || [];
        expect(log.length).toBeGreaterThan(controller.state.history.length);
        log.forEach((c) => expect(c.order.length).toBeGreaterThan(1));
        controller.state.history.forEach((w) => {
            if (w.hohId === undefined) return;
            const hoh = log.find((c) => c.week === w.week && /head of household/i.test(c.title) && !/final/i.test(c.title));
            if (hoh) expect(hoh.order[0]).toBe(w.hohId);
        });

        // through the link and back
        const code = encodeSeason(shared);
        const back = decodeSeason(code)!;
        expect(back.story!.comps).toEqual(shared.story!.comps);
        expect(back.story!.diary).toEqual(shared.story!.diary);
        expect(back.story!.firstNoms).toEqual(shared.story!.firstNoms);
        expect(code.length).toBeLessThan(20000);

        const story = writeStory(back);
        expect(story.title).toBe(`The Season of ${back.cast[back.winner!].name}`);
        expect(story.chapters.length).toBe(back.weeks.length + 1);
        expect(story.chapters[story.chapters.length - 1].key).toBe("finale");
        const text = story.chapters.flatMap((c) => [c.title, ...c.paragraphs]).join("\n");
        expect(text).not.toMatch(/undefined|NaN|Someone/);
        expect(text).not.toMatch(/\b(he|she|his|her|him|himself|herself)\b/i);
        // the scores are in the story, as the comps showed them
        const scored = back.story!.comps.find((c) => c.scores[0]);
        expect(scored).toBeDefined();
        expect(text).toContain(scored!.scores[0]);
        // placeholder scores never show
        back.story!.comps.forEach((c) => c.scores.forEach((sc) => expect(sc).not.toMatch(/\d{7,}/)));
        // the jury's vote adds up
        expect(story.chapters[story.chapters.length - 1].paragraphs.join(" ")).toContain(`By a vote of ${back.jury.filter(([, v]) => v === back.winner).length} to`);
        expect(story.rows[0].id).toBe(back.winner);
    });

    it("old links with no story still read as one, and a broken story in a link is ignored", () => {
        const shared = playedSeason(77).sharedSeason();
        const { story, ...bare } = shared;
        const told = writeStory(decodeSeason(encodeSeason(bare))!);
        expect(told.chapters.length).toBeGreaterThan(1);
        expect(told.chapters.flatMap((c) => c.paragraphs).join(" ")).not.toMatch(/undefined|NaN/);
        // a tampered link: junk in the story's place
        const hacked = encodeSeason({ ...shared, story: { weekNos: [1], firstNoms: [[99]], comps: [{ week: 1, title: "<b>x</b>", name: "", emoji: "", order: [999], scores: [] }], diary: [{ week: 1, id: 999, text: "x" }] } });
        const read = decodeSeason(hacked)!;
        expect(read.story!.comps).toEqual([]);
        expect(read.story!.diary).toEqual([]);
        expect(read.story!.firstNoms).toEqual([[]]);
    });

    it("opens as a book over the page, with a link that opens straight into the story", () => {
        const shared = playedSeason(4242).sharedSeason();
        expect(storyLink(shared)).toMatch(/\?season=S1[A-Za-z0-9_-]+&story=1$/);
        const host = document.createElement("div");
        document.body.appendChild(host);
        let closed = false;
        act(() => {
            ReactDOM.render(<SeasonStoryView season={shared} onClose={() => (closed = true)} />, host);
        });
        const book = document.querySelector(".bbb-story-overlay")!;
        expect(book).not.toBeNull();
        expect(document.body.classList.contains("bbb-story-open")).toBe(true);
        expect(book.textContent).toContain("Week 1");
        expect(book.textContent).toContain("Who won what");
        expect(book.querySelectorAll(".bbb-story-chapter").length).toBeGreaterThan(3);
        act(() => {
            book.querySelector<HTMLButtonElement>(".bbb-story-bar button:last-of-type")!.click();
        });
        expect(closed).toBe(true);
        act(() => {
            ReactDOM.unmountComponentAtNode(host);
        });
        expect(document.body.classList.contains("bbb-story-open")).toBe(false);
    });
});

describe("reviewing the day's season", () => {
    it("right after it ends: the result card has the season to watch back, and back to the results from there", () => {
        window.localStorage.clear();
        const { recordDaily, dailyKey } = require("./daily");
        const { DailyGameOver } = require("../playerMode/ui/dailyCard");
        const shared = playedSeason(77).sharedSeason();
        recordDaily({ key: dailyKey(), when: 1, name: "HG2", placement: 3, castSize: 10, won: false, hohWins: 1, vetoWins: 0, juryVotesFor: 0, juryVotesTotal: 0, weeks: 7, season: encodeSeason(shared) });
        const div = document.createElement("div");
        document.body.appendChild(div);
        act(() => {
            ReactDOM.render(<DailyGameOver />, div);
        });
        expect(div.textContent).toContain("Share your result");
        const review = Array.from(div.querySelectorAll("button")).find((b) => /Review the game/.test(b.textContent || ""))!;
        expect(review).toBeDefined();
        act(() => review.click());
        expect(div.textContent).toContain("Read the story");
        const back = Array.from(div.querySelectorAll("button")).find((b) => /Back to the results/.test(b.textContent || ""));
        expect(back).toBeDefined();
        act(() => back!.click());
        expect(div.textContent).toContain("Share your result");
        ReactDOM.unmountComponentAtNode(div);
        div.remove();
    });
});

describe("recent seasons", () => {
    it("keeps the last few finished seasons (once each), to watch back from the start screen", () => {
        window.localStorage.clear();
        const { loadRecent, MAX_RECENT } = require("./recentSeasons");
        const { RecentSeasons } = require("../playerMode/ui/recentSeasons");
        const controller = playedSeason(91);
        const kept = loadRecent();
        expect(kept.length).toBe(1);
        expect(kept[0].key).toBe(String(controller.state.seed));
        expect(kept[0].you && kept[0].you.name).toBeTruthy();
        expect(decodeSeason(kept[0].season)).not.toBeNull();

        const { recordRecent } = require("./recentSeasons");
        expect(recordRecent({ ...kept[0] })).toBe(false); // the same season again: not twice
        for (let i = 0; i < MAX_RECENT + 2; i++) recordRecent({ ...kept[0], key: `x${i}` });
        expect(loadRecent().length).toBe(MAX_RECENT);

        let opened: any = null;
        const div = document.createElement("div");
        document.body.appendChild(div);
        act(() => {
            ReactDOM.render(<RecentSeasons onReview={(s: any) => (opened = s)} />, div);
        });
        expect(div.textContent).toContain("Your recent seasons");
        const review = Array.from(div.querySelectorAll("button")).find((b) => /Review/.test(b.textContent || ""))!;
        act(() => review.click());
        expect(opened && opened.cast.length).toBe(10);
        ReactDOM.unmountComponentAtNode(div);
        div.remove();
    });
});
