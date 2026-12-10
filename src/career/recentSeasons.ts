import { loadPref, savePref } from "../prefs/prefs";
import { SharedSeason } from "./seasonShare";

// The last few finished seasons on this device (the daily ones are kept with their result: see daily.ts), to
// watch back and read as a story from the start screen. Each is a link code (see seasonShare.ts): a few kilobytes.

export interface RecentSeason {
    key: string; // the season's seed: recorded once
    when: number;
    season: string; // the link code
    winner: string;
    castSize: number;
    you?: { name: string; placement: number }; // the player on this device, if one played (not when watching)
    watched?: boolean;
    online?: boolean;
}

const KEY = "recentSeasons";
export const MAX_RECENT = 6;

export function loadRecent(): RecentSeason[] {
    const list = loadPref<RecentSeason[]>(KEY, []);
    return Array.isArray(list) ? list.filter((r) => r && typeof r.season === "string" && typeof r.key === "string") : [];
}

// Keeps a season that just ended, newest first (only once: a reload of the game-over screen doesn't add it again).
export function recordRecent(entry: RecentSeason): boolean {
    const list = loadRecent();
    if (list.some((r) => r.key === entry.key)) return false;
    savePref(KEY, [entry, ...list].slice(0, MAX_RECENT));
    return true;
}

export function forgetRecent(key: string) {
    savePref(KEY, loadRecent().filter((r) => r.key !== key));
}

// Who won, out of the shared season.
export function winnerName(season: SharedSeason): string {
    return season.winner !== undefined && season.cast[season.winner] ? season.cast[season.winner].name : "";
}
