interface InitPlayerProfile {
    readonly name: string;
    readonly imageURL: string;
    readonly social?: number;
    readonly comp?: number;
    readonly persuasion?: number;
    readonly physical?: number;
    readonly memory?: number;
    readonly brains?: number;
    readonly gender?: Gender;
}

// "x": anyone who isn't a man ("m") or a woman ("f"). Bots get on a little better with their own (see sameGenderPull).
export type Gender = "m" | "f" | "x";
export const GENDERS: { id: Gender; emoji: string; label: string }[] = [
    { id: "m", emoji: "♂️", label: "Man" },
    { id: "f", emoji: "♀️", label: "Woman" },
    { id: "x", emoji: "⚧️", label: "Other" },
];

// A returning houseguest's last season, in short.
export interface PastSeason {
    placement: number;
    castSize: number;
    won: boolean;
    comps: number; // comp wins
    story: string; // "Won a 12-person season", "Runner-up of 16", "First out of 12"...
    // what happened between them and the player they shared that season with (by the player's name)
    withPlayer?: { name: string; feeling: number; why: string };
}

// Stats range from MIN_STAT to MAX_STAT. DEFAULT_STAT is neutral (no advantage or disadvantage).
export const MIN_STAT = 1;
export const MAX_STAT = 10;
export const DEFAULT_STAT = 5;

export class PlayerProfile {
    public name: string = "";
    public imageURL: string = "";
    public castingScreenId?: number | undefined = 0;
    // Likability (kept as `social` so older casts and saves read the same): other houseguests like you more,
    // so you make more friends and get more jury votes.
    public social?: number = DEFAULT_STAT;
    // Persuasion: how well you talk people round, lie and keep a secret, and read the room. Missing: the Social
    // score (casts from before the split).
    public persuasion?: number;
    // The comp skills, one per kind of comp (see compStat). Missing: the old single Comp score.
    public physical?: number;
    public memory?: number;
    public brains?: number;
    // The old single Comp score: casts from before the split. Every comp skill left out falls back on it.
    public comp?: number = DEFAULT_STAT;
    public gender?: Gender;
    // Hall seasons: the same bot as in the season they came from (see career/halls.ts)
    public personality?: string;
    public throws?: number;
    // All-Stars: what they did in the season they're coming back from (see career/halls.ts)
    public past?: PastSeason;
    // what they love and can't stand (interest ids, see playerMode/social/interests.ts): a player's own choice;
    // anyone without them gets some dealt at the start of the season
    public likes?: string[];
    public dislikes?: string[];
    constructor(init: InitPlayerProfile) {
        if (!init) {
            return;
        }
        Object.assign(this, init);
    }
}

export function clampStat(n: number | undefined): number {
    if (n === undefined || isNaN(n)) return DEFAULT_STAT;
    return Math.min(MAX_STAT, Math.max(MIN_STAT, Math.round(n)));
}

export function getSocial(profile: { social?: number }): number {
    return clampStat(profile.social);
}

// Birds of a feather: two houseguests of the same gender get on a little better from the start, and are a little
// likelier to want each other in an alliance ("the girls' alliance"). A nudge, never the deciding thing.
export const SAME_GENDER_PULL = 0.08;
export function sameGenderPull(a: { gender?: Gender }, b: { gender?: Gender }): number {
    return a.gender && a.gender === b.gender ? SAME_GENDER_PULL : 0;
}

export interface Stats {
    social?: number;
    persuasion?: number;
    comp?: number;
    physical?: number;
    memory?: number;
    brains?: number;
}

export function getPersuasion(profile: Stats): number {
    return clampStat(profile.persuasion ?? profile.social);
}

// The three comp skills: endurance and reflexes, memory and the house quizzes, puzzles and estimating.
export type CompStat = "physical" | "memory" | "brains";
export const COMP_STATS: CompStat[] = ["physical", "memory", "brains"];

export function getCompStat(profile: Stats, stat: CompStat): number {
    return clampStat(profile[stat] ?? profile.comp);
}
export const getPhysical = (p: Stats) => getCompStat(p, "physical");
export const getMemory = (p: Stats) => getCompStat(p, "memory");
export const getBrains = (p: Stats) => getCompStat(p, "brains");

// Overall comp strength (the three skills' average): how much of a comp threat someone is.
export function getComp(profile: Stats): number {
    return clampStat((getPhysical(profile) + getMemory(profile) + getBrains(profile)) / 3);
}

// Their whole social game, liked and persuasive alike: how much of a social threat someone is.
export function getSocialGame(profile: Stats): number {
    return clampStat((getSocial(profile) + getPersuasion(profile)) / 2);
}

// Every stat a profile has, for copying them onto another (a houseguest, a returning All-Star...).
export function statsOf(p: Stats & { gender?: Gender }): Stats & { gender?: Gender } {
    const out: Stats & { gender?: Gender } = { social: p.social, comp: p.comp };
    (["persuasion", "physical", "memory", "brains"] as const).forEach((k) => {
        if (p[k] !== undefined) out[k] = p[k];
    });
    if (p.gender) out.gender = p.gender;
    return out;
}

// Every stat set at random (`roll`: one 1-10 score), the old Comp score as their average.
export function rolledStats(roll: () => number): Required<Stats> {
    const physical = roll();
    const memory = roll();
    const brains = roll();
    return { social: roll(), persuasion: roll(), physical, memory, brains, comp: clampStat((physical + memory + brains) / 3) };
}

// The stats, short, for a caption: "😊5 🗣️6 💪7 🧩4 🧠8" (the comp emojis as in the rules: 🧩 memory, 🧠 skill).
export const STAT_INFO: { key: keyof Stats & string; emoji: string; label: string; about: string }[] = [
    { key: "social", emoji: "😊", label: "Likability", about: "other houseguests like them more, so they make more friends and get more jury votes" },
    { key: "persuasion", emoji: "🗣️", label: "Persuasion", about: "they talk people round, lie, keep secrets and read the room better" },
    { key: "physical", emoji: "💪", label: "Physical", about: "endurance and reflex comps" },
    { key: "memory", emoji: "🧩", label: "Memory", about: "memory comps and quizzes about the season" },
    { key: "brains", emoji: "🧠", label: "Brains", about: "puzzles, numbers and estimating comps" },
];
export function statValue(p: Stats, key: keyof Stats): number {
    if (key === "social") return getSocial(p);
    if (key === "persuasion") return getPersuasion(p);
    if (key === "comp") return getComp(p);
    return getCompStat(p, key);
}
export function statLine(p: Stats): string {
    return STAT_INFO.map((s) => `${s.emoji}${statValue(p, s.key)}`).join(" ");
}
