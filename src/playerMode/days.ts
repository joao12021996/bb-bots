// The season's calendar. The first eviction is on Day 10 and each one after it is 7 days after the last, finale
// night included. A Double (or Triple) Eviction is a whole week played on the night of the eviction before it: its
// Head of Household, nominations, veto and vote all happen that same day, and the week after it starts the next
// morning as usual, with its eviction 7 days on.

export const FIRST_EVICTION_DAY = 10;
export const DAYS_BETWEEN_EVICTIONS = 7;

interface Cast {
    houseguests: { length: number } | { returns?: number }[];
    sameNightWeeks?: number[]; // weeks played on the night of the eviction before them (a Double Eviction)
}

// Weeks in the season: one per eviction down to the final 3, plus the finale. Someone coming back (a Battle Back)
// means one more eviction, so one more week.
export function totalWeeks(gs: Cast): number {
    const hgs = gs.houseguests;
    const back = Array.isArray(hgs) ? (hgs as { returns?: number }[]).reduce((n: number, hg) => n + ((hg && hg.returns) || 0), 0) : 0;
    return Math.max(1, hgs.length - 2 + back);
}

// A week played the same night as the eviction before it (never the first week).
export function sameNight(gs: Cast, week: number): boolean {
    return week > 1 && !!gs.sameNightWeeks && gs.sameNightWeeks.includes(week);
}

function clampWeek(gs: Cast, week: number): number {
    return Math.max(1, Math.min(week, totalWeeks(gs)));
}

// The week's eviction night (the finale's, for the last week).
export function evictionDay(gs: Cast, week: number): number {
    const w = clampWeek(gs, week);
    let day = FIRST_EVICTION_DAY;
    for (let k = 2; k <= w; k++) if (!sameNight(gs, k)) day += DAYS_BETWEEN_EVICTIONS;
    return day;
}

// Finale night: the last day of the season.
export function lastDay(gs: Cast): number {
    return evictionDay(gs, totalWeeks(gs));
}

export function weekStartDay(gs: Cast, week: number): number {
    if (week <= 1) return 1;
    if (week > totalWeeks(gs)) return lastDay(gs) + 1;
    const before = evictionDay(gs, week - 1);
    return sameNight(gs, week) ? before : before + 1;
}

// The day something happens: `part` runs from 0 (the week's first day) to 1 (eviction night).
export function dayOf(gs: Cast, week: number, part: number): number {
    const w = clampWeek(gs, week);
    const start = weekStartDay(gs, w);
    const end = evictionDay(gs, w);
    return start + Math.round(Math.max(0, Math.min(1, part)) * (end - start));
}

// When the week's main events happen.
export const DAY_PART = { hoh: 0, nominations: 0.2, veto: 0.5, vetoCeremony: 0.65, blockbuster: 0.8, eviction: 1 };

export function dayLabel(gs: Cast, week: number, part: number): string {
    return `Day ${dayOf(gs, week, part)}`;
}
