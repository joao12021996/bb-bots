import { BehaviorSubject } from "rxjs";
import { loadPref, savePref } from "./prefs";

// Who plays on this device: a name and an avatar (a cartoon, or a photo kept as a small data: URL). Set on the
// profile page, which opens the first time they start a game; the daily, "play as yourself" and online games start
// from it. Never required to be stored: storage can be unavailable, and then it's asked for again next visit.

export interface Profile {
    name: string;
    imageURL: string;
}

const KEY = "profile";
export const PROFILE_NAME_MAX = 24;

export function loadProfile(): Profile | null {
    const p = loadPref<Profile | null>(KEY, null);
    return p && typeof p.name === "string" && p.name.trim() ? { name: p.name.trim(), imageURL: typeof p.imageURL === "string" ? p.imageURL : "" } : null;
}

export const profile$ = new BehaviorSubject<Profile | null>(loadProfile());

export function saveProfile(p: Profile) {
    const clean = { name: p.name.trim().slice(0, PROFILE_NAME_MAX), imageURL: p.imageURL };
    savePref(KEY, clean);
    // the daily and online games remember a name of their own: keep them in step
    savePref("dailyName", clean.name);
    if (!clean.imageURL.startsWith("blob:")) savePref("dailyFace", clean.imageURL);
    try {
        window.localStorage.setItem("bbb-online-name", clean.name);
    } catch (e) {
        // fine
    }
    profile$.next(clean);
}

// A name from before there were profiles (the daily's, or the one used online), to start the page with.
export function earlierName(): string {
    let online = "";
    try {
        online = window.localStorage.getItem("bbb-online-name") || "";
    } catch (e) {
        // fine
    }
    return loadPref<string>("dailyName", "") || online;
}

export function earlierFace(): string {
    return loadPref<string>("dailyFace", "");
}
