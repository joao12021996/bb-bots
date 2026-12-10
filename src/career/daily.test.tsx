import { dailyBest, dailyKey, dailyNumber, dailyResult, dailySeed, dailyShareText, dailyStreak, DailyResult, msUntilNextDaily, recordDaily } from "./daily";

function result(key: string, over: Partial<DailyResult> = {}): DailyResult {
    return { key, when: 1, name: "Sam", placement: 4, castSize: 12, won: false, hohWins: 2, vetoWins: 1, juryVotesFor: 0, juryVotesTotal: 0, weeks: 8, ...over };
}

describe("the daily season", () => {
    beforeEach(() => window.localStorage.clear());

    it("goes by the device's own day, and the same date makes the same seed", () => {
        expect(dailyKey(new Date(2026, 10, 14, 23, 59, 59))).toBe("2026-11-14");
        expect(dailyKey(new Date(2026, 10, 15, 0, 0, 1))).toBe("2026-11-15");
        expect(dailyKey(new Date(2026, 0, 5, 12))).toBe("2026-01-05");
        expect(dailySeed("2026-11-14")).toBe(dailySeed("2026-11-14"));
        expect(dailySeed("2026-11-14")).not.toBe(dailySeed("2026-11-15"));
        expect(dailySeed("2026-11-14")).toBeGreaterThan(0);
        expect(dailyNumber("2026-11-14")).toBe(1);
        expect(dailyNumber("2026-11-20")).toBe(7);
    });

    it("counts down to the next one", () => {
        expect(msUntilNextDaily(new Date(2026, 10, 14, 23, 0, 0))).toBe(3600000);
        expect(msUntilNextDaily(new Date(2026, 10, 14, 0, 0, 0))).toBe(86400000);
    });

    it("only the first finish of the day counts", () => {
        expect(recordDaily(result("2026-11-14", { placement: 6 }))).toBe(true);
        expect(recordDaily(result("2026-11-14", { placement: 1, won: true }))).toBe(false);
        expect(dailyResult("2026-11-14")!.placement).toBe(6);
        expect(dailyResult("2026-11-15")).toBeUndefined();
    });

    it("keeps the finished season to review for two weeks; the result itself stays", () => {
        for (let d = 1; d <= 20; d++) recordDaily(result(`2026-11-${String(d).padStart(2, "0")}`, { season: `S1code${d}` }));
        expect(dailyResult("2026-11-20")!.season).toBe("S1code20");
        expect(dailyResult("2026-11-07")!.season).toBe("S1code7");
        expect(dailyResult("2026-11-06")!.season).toBeUndefined();
        expect(dailyResult("2026-11-01")!.placement).toBe(4);
    });

    it("a streak runs through yesterday, and ends after a missed day", () => {
        const results: { [k: string]: DailyResult } = {};
        ["2026-11-10", "2026-11-12", "2026-11-13", "2026-11-14"].forEach((k) => (results[k] = result(k)));
        expect(dailyStreak("2026-11-14", results)).toBe(3);
        // not played yet today: still alive
        expect(dailyStreak("2026-11-15", results)).toBe(3);
        // a whole day missed: gone
        expect(dailyStreak("2026-11-16", results)).toBe(0);
        expect(dailyStreak("2026-11-14", {})).toBe(0);
    });

    it("keeps the best finish and the wins", () => {
        const results = { a: result("a", { placement: 5 }), b: result("b", { placement: 1, won: true }) };
        expect(dailyBest(results)).toEqual({ played: 2, wins: 1, best: 1 });
        expect(dailyBest({})).toEqual({ played: 0, wins: 0, best: null });
    });

    it("shares how far you got, without saying who did what", () => {
        const text = dailyShareText(result("2026-11-14"), 3);
        expect(text.split("\n")).toEqual(["Houseguest Bots Daily #1", "🏠 4th of 12", "🟪🟪🟪🟪🟪🟪🟪🟪🚪⬛⬛⬛", "👑 2 · 🏅 1 · 🔥 3 days", "https://spotlegame.co.uk/houseguests/"]);
        const won = dailyShareText(result("2026-11-15", { placement: 1, won: true, juryVotesFor: 4, juryVotesTotal: 5 }));
        expect(won).toContain("🥇 Won · jury 4-1");
        expect(won).toContain("🟪🟪🟪🟪🟪🟪🟪🟪🟪🟪🟪👑");
        expect(won).not.toContain("🔥");
    });
});

describe("the daily: badges, and how everyone else did", () => {
    const { dailyBadges, standingText, dailyPlaceCounter } = require("./daily");

    it("earns badges for what the day went like", () => {
        const labels = (r: DailyResult, streak = 0) => dailyBadges(r, streak).map((b: { label: string }) => b.label);
        expect(labels(result("a", { won: true, placement: 1, juryVotesFor: 5, juryVotesTotal: 5, nominated: 0 }), 7)).toEqual([
            "Won the day",
            "Every jury vote",
            "Never nominated",
            "Comp beast",
            "7 days in a row",
        ]);
        expect(labels(result("a", { placement: 3, hohWins: 0, vetoWins: 0, nominated: 2 }), 2)).toEqual(["Made the final three"]);
        expect(labels(result("a", { placement: 9, hohWins: 0, vetoWins: 0 }))).toEqual([]); // results from before `nominated`: no shield
    });

    it("compares with everyone who finished, and says nothing with too few", () => {
        expect(dailyPlaceCounter("2026-12-09", 3)).toBe("daily:2026-12-09:place:3");
        expect(standingText(3, { places: { 1: 1, 3: 1 }, total: 2 })).toBeNull();
        const s = standingText(3, { places: { 1: 2, 2: 3, 3: 5, 7: 6, 12: 4 }, total: 20 });
        expect(s!.better).toBe(50);
        expect(s!.line).toBe("20 players have finished today's season. You did better than 50% of them.");
    });

    it("draws how everyone finished on the card, yours marked", () => {
        const React = require("react");
        const ReactDOM = require("react-dom");
        const { act } = require("react-dom/test-utils");
        const { DailyStandingView } = require("../playerMode/ui/dailyCard");
        const div = document.createElement("div");
        act(() => {
            ReactDOM.render(
                React.createElement(DailyStandingView, { result: result("a", { placement: 3, castSize: 5 }), streak: 3, standing: { places: { 1: 2, 3: 4, 5: 1 }, total: 7 } }),
                div
            );
        });
        expect(div.querySelectorAll(".bbb-daily-place").length).toBe(5);
        expect(div.querySelector(".bbb-daily-place.is-mine")!.getAttribute("title")).toBe("3rd: 4 players");
        expect(div.textContent).toContain("3 days in a row");
        expect(div.textContent).toContain("better than 14%");
        ReactDOM.unmountComponentAtNode(div);
    });
});
