import { Gender, GENDERS } from "../model/playerProfile";
import { DISLIKES_EACH, Interests, interestsValid, LIKES_EACH } from "../playerMode/social/interests";

// The player's own likes and dislikes, kept on this device and used in every season they play as themselves
// (offline, the daily, and online: they go with their seat). Left unset: they get some dealt, like everyone else.

const KEY = "bbb-my-interests";

export function loadMyInterests(): Interests | null {
    try {
        const x = JSON.parse(window.localStorage.getItem(KEY) || "null");
        return x && Array.isArray(x.likes) && Array.isArray(x.dislikes) && interestsValid(x) && x.likes.length > 0 ? cleanInterests(x)! : null;
    } catch (e) {
        return null;
    }
}

export function saveMyInterests(x: Interests | null) {
    try {
        if (!x || (x.likes.length === 0 && x.dislikes.length === 0)) window.localStorage.removeItem(KEY);
        else window.localStorage.setItem(KEY, JSON.stringify(x));
    } catch (e) {
        // storage full or blocked: they'll just get dealt some
    }
}

// Whatever came in (a link, another device): only real interest ids, the right number, holding together.
export function cleanInterests(x: any): Interests | null {
    if (!x || !Array.isArray(x.likes) || !Array.isArray(x.dislikes)) return null;
    const ids = (list: any[], n: number) => list.filter((id) => typeof id === "string").slice(0, n);
    const out = { likes: ids(x.likes, LIKES_EACH), dislikes: ids(x.dislikes, DISLIKES_EACH) };
    return out.likes.length > 0 && interestsValid(out) ? out : null;
}

// The player's own gender, kept on this device like their interests (null: not set).
const GENDER_KEY = "bbb-my-gender";
export function cleanGender(x: any): Gender | null {
    return GENDERS.some((g) => g.id === x) ? (x as Gender) : null;
}
export function loadMyGender(): Gender | null {
    try {
        return cleanGender(window.localStorage.getItem(GENDER_KEY));
    } catch (e) {
        return null;
    }
}
export function saveMyGender(g: Gender | null) {
    try {
        if (g) window.localStorage.setItem(GENDER_KEY, g);
        else window.localStorage.removeItem(GENDER_KEY);
    } catch (e) {
        // storage blocked: it just won't be remembered
    }
}

// A profile with the player's own likes and dislikes on it (if they've set any), and their gender, unless the
// profile has one already (playing as a cast member: theirs stands).
export function withMyInterests<T extends object>(profile: T, mine: Interests | null = loadMyInterests(), gender: Gender | null = loadMyGender()): T {
    const out: any = mine ? { ...profile, likes: [...mine.likes], dislikes: [...mine.dislikes] } : { ...profile };
    if (gender && !out.gender) out.gender = gender;
    return out;
}
