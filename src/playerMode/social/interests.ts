import { hash01 } from "./personality";

// What houseguests like and can't stand: about five of each. Shared tastes bring people together (a small nudge on
// day one, and more as they find out about them); clashing ones push them apart. Most are everyday things; a few are
// about how people play (see GAME_TRAITS), and those change how a houseguest takes what happens in the house.
//
// Each interest has a family, and a direction in it (`pole`): a houseguest's feelings about one family all point the
// same way. So nobody "loves hiking" and "hates the outdoors" (same direction, opposite feelings), or loves both "early
// mornings" and "staying up late" (opposite directions, same feeling); but loving a tidy house and hating mess is fine.
// Some only make sense one way round (nobody loves liars): `side`.

export type InterestKind = "hobby" | "taste" | "game";

export interface Interest {
    id: string;
    name: string; // reads after "loves" / "can't stand": "cooking", "horror movies"
    family: string;
    kind: InterestKind;
    side?: "like" | "dislike"; // only ever on this side
    pole?: -1; // the opposite end of its family from the rest (see above)
    // an activity the house can do together (see INTEREST_EVENTS)
    event?: string;
}

const I = (id: string, name: string, family: string, kind: InterestKind = "hobby", extra: Partial<Interest> = {}): Interest => ({
    id,
    name,
    family,
    kind,
    ...extra,
});

export const INTERESTS: Interest[] = [
    // the outdoors
    I("hiking", "hiking", "outdoors"),
    I("camping", "camping", "outdoors"),
    I("outdoors", "the outdoors", "outdoors"),
    I("gardening", "gardening", "outdoors"),
    I("fishing", "fishing", "outdoors"),
    I("beach", "the beach", "beach"),
    I("swimming", "swimming", "beach"),
    I("sunbathing", "sunbathing", "beach"),
    // staying in
    I("reading", "reading", "books"),
    I("poetry", "poetry", "books"),
    I("puzzles", "puzzles", "puzzles"),
    I("boardgames", "board games", "puzzles", "hobby", { event: "games" }),
    I("chess", "chess", "puzzles"),
    I("videogames", "video games", "screens"),
    I("anime", "anime", "screens"),
    I("realitytv", "reality TV", "tv"),
    I("bigbrother", "watching Big Brother", "tv"),
    I("trueCrime", "true crime", "crime"),
    I("horror", "horror movies", "horror", "taste", { event: "movie" }),
    I("romcoms", "rom-coms", "romcoms", "taste", { event: "movie" }),
    I("musicals", "musicals", "theatre"),
    I("theatre", "the theatre", "theatre"),
    // fitness
    I("gym", "the gym", "gym", "hobby", { event: "workout" }),
    I("running", "running", "running", "hobby", { event: "workout" }),
    I("yoga", "yoga", "yoga", "hobby", { event: "workout" }),
    I("teamSports", "team sports", "sports"),
    I("football", "football", "sports"),
    I("basketball", "basketball", "sports"),
    I("boxing", "boxing", "combat"),
    I("martialArts", "martial arts", "combat"),
    I("climbing", "rock climbing", "climbing"),
    I("cycling", "cycling", "cycling"),
    I("surfing", "surfing", "surfing"),
    I("skiing", "skiing", "snow"),
    I("cold", "the cold", "snow", "taste"),
    // food
    I("cooking", "cooking", "cooking", "hobby", { event: "cooking" }),
    I("baking", "baking", "cooking", "hobby", { event: "cooking" }),
    I("hosting", "hosting dinners", "cooking", "hobby", { event: "cooking" }),
    I("spicy", "spicy food", "spicy", "taste"),
    I("sushi", "sushi", "seafood", "taste"),
    I("seafood", "seafood", "seafood", "taste"),
    I("fastFood", "fast food", "junk", "taste"),
    I("sweets", "sweets", "sugar", "taste"),
    I("coffee", "coffee", "coffee", "taste"),
    I("tea", "tea", "tea", "taste"),
    I("vegan", "vegan food", "meat", "taste", { pole: -1 }),
    I("steak", "a good steak", "meat", "taste"),
    I("wine", "wine", "drinking", "taste"),
    I("cocktails", "cocktails", "drinking", "taste"),
    I("healthyEating", "eating clean", "junk", "taste", { pole: -1 }),
    // music and nights out
    I("karaoke", "karaoke", "singing", "hobby", { event: "karaoke" }),
    I("singing", "singing", "singing", "hobby", { event: "karaoke" }),
    I("dancing", "dancing", "dancing", "hobby", { event: "party" }),
    I("partying", "partying", "nightlife", "hobby", { event: "party" }),
    I("clubbing", "clubbing", "nightlife", "hobby", { event: "party" }),
    I("country", "country music", "country", "taste"),
    I("rap", "rap", "rap", "taste"),
    I("pop", "pop music", "pop", "taste"),
    I("rock", "rock music", "rock", "taste"),
    I("jazz", "jazz", "jazz", "taste"),
    I("loudMusic", "loud music", "noise", "taste"),
    I("quiet", "peace and quiet", "noise", "taste", { pole: -1 }),
    // daily life
    I("mornings", "early mornings", "sleep", "taste"),
    I("lateNights", "staying up late", "sleep", "taste", { pole: -1 }),
    I("naps", "naps", "naps", "taste"),
    I("tidy", "a tidy house", "tidy", "taste"),
    I("cleaning", "cleaning", "tidy", "hobby"),
    I("messy", "mess", "tidy", "taste", { pole: -1, side: "dislike" }),
    I("bigGroups", "big groups", "crowds", "taste"),
    I("alone", "time alone", "crowds", "taste", { pole: -1 }),
    I("smallTalk", "small talk", "smalltalk", "taste"),
    I("deepTalks", "deep talks", "deep", "taste"),
    I("gossip", "gossip", "gossip", "taste"),
    I("pranks", "pranks", "pranks", "hobby"),
    I("jokes", "bad jokes", "jokes", "taste"),
    I("drama", "drama", "drama", "taste"),
    I("routines", "routines", "routine", "taste"),
    I("surprises", "surprises", "routine", "taste", { pole: -1 }),
    // animals
    I("dogs", "dogs", "dogs", "taste"),
    I("cats", "cats", "cats", "taste"),
    I("horses", "horses", "horses", "taste"),
    I("bugs", "bugs", "bugs", "taste", { side: "dislike" }),
    // making and doing
    I("fashion", "fashion", "fashion", "hobby", { event: "fashion" }),
    I("makeup", "makeup", "makeup", "hobby", { event: "spa" }),
    I("tattoos", "tattoos", "tattoos", "taste"),
    I("art", "art", "art", "hobby", { event: "crafts" }),
    I("photography", "photography", "photography", "hobby", { event: "crafts" }),
    I("crafts", "crafts", "crafts", "hobby", { event: "crafts" }),
    I("knitting", "knitting", "crafts", "hobby", { event: "crafts" }),
    I("cars", "cars", "cars", "hobby"),
    I("tech", "tech", "tech", "hobby"),
    I("science", "science", "science", "hobby", { event: "trivia" }),
    I("history", "history", "history", "hobby", { event: "trivia" }),
    I("travel", "travel", "travel", "hobby"),
    I("languages", "languages", "travel", "hobby"),
    I("astrology", "astrology", "astrology", "taste"),
    I("meditation", "meditation", "yoga", "hobby", { event: "spa" }),
    I("podcasts", "podcasts", "podcasts", "taste", { event: "trivia" }),
    I("socialMedia", "social media", "phones", "taste"),
    I("selfies", "selfies", "phones", "taste"),
    I("shopping", "shopping", "shopping", "hobby", { event: "fashion" }),
    I("thrifting", "thrifting", "shopping", "hobby", { event: "fashion" }),
    I("kids", "kids", "kids", "taste"),
    I("competition", "competing", "competing", "taste"),
    I("winning", "winning", "competing", "taste"),
    // how people play (see GAME_TRAITS)
    I("liars", "liars", "honesty", "game", { pole: -1, side: "dislike" }),
    I("honesty", "honesty", "honesty", "game", { side: "like" }),
    I("loyalty", "loyalty", "loyalty", "game", { side: "like" }),
    I("backstabbers", "backstabbers", "loyalty", "game", { pole: -1, side: "dislike" }),
    I("showmances", "showmances", "showmances", "game"),
    I("underdogs", "underdogs", "underdogs", "game", { side: "like" }),
    I("floaters", "floaters", "floaters", "game", { side: "dislike" }),
    I("bigMoves", "big moves", "bigMoves", "game", { side: "like" }),
    I("compBeasts", "comp beasts", "compBeasts", "game", { side: "dislike" }),
];

export const INTEREST_BY_ID: { [id: string]: Interest } = Object.fromEntries(INTERESTS.map((i) => [i.id, i]));

export const LIKES_EACH = 5;
export const DISLIKES_EACH = 5;
export const MAX_GAME_TRAITS = 2;

export interface Interests {
    likes: string[];
    dislikes: string[];
}

// Whether a set of likes and dislikes holds together: no family on both sides, no one-way interest the wrong way
// round, nothing twice, and not too many about the game.
export function interestsValid(x: Interests): boolean {
    const all = [...x.likes, ...x.dislikes];
    if (all.some((id) => !INTEREST_BY_ID[id]) || new Set(all).size !== all.length) return false;
    // which way each family points for them: +1 for the family, -1 against
    const way: { [family: string]: number } = {};
    const sides = [...x.likes.map((id) => ({ id, s: 1 })), ...x.dislikes.map((id) => ({ id, s: -1 }))];
    for (const { id, s } of sides) {
        const i = INTEREST_BY_ID[id];
        const w = s * (i.pole ?? 1);
        if (way[i.family] !== undefined && way[i.family] !== w) return false;
        way[i.family] = w;
    }
    if (x.likes.some((id) => INTEREST_BY_ID[id].side === "dislike") || x.dislikes.some((id) => INTEREST_BY_ID[id].side === "like")) return false;
    return all.filter((id) => INTEREST_BY_ID[id].kind === "game").length <= MAX_GAME_TRAITS;
}

// Whether `id` can go on `side`, given what's chosen already.
export function canAdd(x: Interests, id: string, side: "like" | "dislike"): boolean {
    const next = side === "like" ? { ...x, likes: [...x.likes, id] } : { ...x, dislikes: [...x.dislikes, id] };
    return interestsValid(next);
}

// Someone's likes and dislikes, from a seed: the same for the same seed, every time (online, every device).
export function dealInterests(seed: string, likes = LIKES_EACH, dislikes = DISLIKES_EACH): Interests {
    const order = [...INTERESTS].sort((a, b) => hash01(`${seed}:${a.id}`) - hash01(`${seed}:${b.id}`));
    const out: Interests = { likes: [], dislikes: [] };
    // alternate, so likes don't take every good family first
    for (let round = 0; round < Math.max(likes, dislikes); round++) {
        (["like", "dislike"] as const).forEach((side) => {
            const list = side === "like" ? out.likes : out.dislikes;
            if (list.length >= (side === "like" ? likes : dislikes)) return;
            const pick = order.find((i) => canAdd(out, i.id, side) && !(hash01(`${seed}:${i.id}:skip`) < 0.3 && i.kind === "game"));
            if (pick) list.push(pick.id);
        });
    }
    return out;
}

// A player's own (from their profile), if they hold together; otherwise dealt.
export function interestsFor(profile: { likes?: string[]; dislikes?: string[] }, seed: string): Interests {
    if (profile.likes && profile.dislikes) {
        const own = { likes: profile.likes.slice(0, LIKES_EACH), dislikes: profile.dislikes.slice(0, DISLIKES_EACH) };
        if (own.likes.length > 0 && interestsValid(own)) return own;
    }
    return dealInterests(seed);
}

// How well two people's tastes go together: shared likes and shared dislikes count for, one loving what the other
// can't stand counts against. About -3 to 3.
export function compatibility(a: Interests, b: Interests): number {
    const shared = a.likes.filter((id) => b.likes.includes(id)).length + 0.5 * a.dislikes.filter((id) => b.dislikes.includes(id)).length;
    const clash = a.likes.filter((id) => b.dislikes.includes(id)).length + b.likes.filter((id) => a.dislikes.includes(id)).length;
    return shared - 0.75 * clash;
}

// What two people have in common, and where they clash.
export function common(a: Interests, b: Interests): { likes: string[]; dislikes: string[]; clashes: { id: string; likerIsA: boolean }[] } {
    return {
        likes: a.likes.filter((id) => b.likes.includes(id)),
        dislikes: a.dislikes.filter((id) => b.dislikes.includes(id)),
        clashes: [
            ...a.likes.filter((id) => b.dislikes.includes(id)).map((id) => ({ id, likerIsA: true })),
            ...b.likes.filter((id) => a.dislikes.includes(id)).map((id) => ({ id, likerIsA: false })),
        ],
    };
}

// Day one: a small nudge from first impressions, never more than this either way.
export const FIRST_IMPRESSION_MAX = 0.12;
export function firstImpression(a: Interests, b: Interests): number {
    return Math.max(-FIRST_IMPRESSION_MAX, Math.min(FIRST_IMPRESSION_MAX, 0.04 * compatibility(a, b)));
}

export function interestName(id: string): string {
    return INTEREST_BY_ID[id] ? INTEREST_BY_ID[id].name : id;
}

export function hasTrait(x: Interests | undefined, id: string): boolean {
    return !!x && (x.likes.includes(id) || x.dislikes.includes(id));
}

// Lines for talking about them.
const SAY = {
    love: ["I love {x}.", "Honestly? {X} is my thing.", "I could talk about {x} all day.", "{X}. Every time."],
    hate: ["I can't stand {x}.", "{X}? No thank you.", "Don't get me started on {x}.", "Honestly, {x} is the worst."],
    shared: ["Wait, you love {x} too?!", "No way, me too! {X}!", "Okay, we're friends now. {X}!"],
    sharedHate: ["Right?! {X} is the worst.", "Finally, someone who gets it. {X}, ugh.", "Same. I can't with {x}."],
    clashLove: ["Wait, you don't like {x}? Who doesn't like {x}?", "Okay, we're going to have to disagree on {x}."],
    clashHate: ["You love {x}? Oh no.", "{X}? Really? I can't stand it."],
};

export function interestLine(kind: keyof typeof SAY, id: string, key: string): string {
    const list = SAY[kind];
    const x = interestName(id);
    const X = x.charAt(0).toUpperCase() + x.slice(1);
    return list[Math.floor(hash01(`${key}:${kind}:${id}`) * list.length)].split("{x}").join(x).split("{X}").join(X);
}

// House events built around an interest (see INTEREST_EVENTS): who enjoys them and who sulks.
export interface InterestEvent {
    id: string;
    name: string;
    emoji: string;
    pitch: string; // the announcement
}

export const INTEREST_EVENTS: { [id: string]: InterestEvent } = {
    cooking: { id: "cooking", name: "Cooking Night", emoji: "🍳", pitch: "The house is cooking dinner together tonight. Grab an apron." },
    movie: { id: "movie", name: "Movie Night", emoji: "🎬", pitch: "Movie night in the living room: popcorn, blankets, and one very loud TV." },
    workout: { id: "workout", name: "Workout Challenge", emoji: "🏋️", pitch: "A backyard workout challenge. Nothing's on the line but pride." },
    karaoke: { id: "karaoke", name: "Karaoke Night", emoji: "🎤", pitch: "There's a karaoke machine in the living room. Somebody's going to sing." },
    party: { id: "party", name: "House Party", emoji: "🎉", pitch: "Big Brother sent drinks and a playlist. It's a party." },
    games: { id: "games", name: "Game Night", emoji: "🎲", pitch: "Board games at the kitchen table. It'll get competitive." },
    spa: { id: "spa", name: "Spa Day", emoji: "🧖", pitch: "Face masks, cucumbers and robes in the backyard. Relax, if you can." },
    trivia: { id: "trivia", name: "Trivia Night", emoji: "🧠", pitch: "A pub quiz in the kitchen. Teams of two, bragging rights only." },
    fashion: { id: "fashion", name: "Fashion Show", emoji: "👗", pitch: "Everyone's raiding everyone's suitcases for a runway show tonight." },
    crafts: { id: "crafts", name: "Arts and Crafts", emoji: "🎨", pitch: "Glitter, glue and paint on the kitchen table. Make something for home." },
};

// The interests that make someone enjoy (or hate) an event.
export function eventInterests(eventId: string): string[] {
    return INTERESTS.filter((i) => i.event === eventId).map((i) => i.id);
}

// ---------- talking about them ----------

// "What are you into?" / "What do you hate?": which side they're asking about.
export function asksInterests(text: string): "like" | "dislike" | null {
    const t = text.toLowerCase().replace(/[‘’`]/g, "'");
    if (/what (do|don't|dont) (you|u) (hate|dislike|not like|can'?t stand)|what can'?t (you|u) stand|(your|ur) (pet peeves?|dislikes)|what annoys (you|u)|what (do|don't) you hate/.test(t))
        return "dislike";
    if (/what (do|are) (you|u) (like|love|enjoy|into)|what('?s| is| are) (your|ur) (hobb(y|ies)|interests?|passions?|thing)|(your|ur) hobb|what do (you|u) do for fun|what makes (you|u) happy|into anything/.test(t))
        return "like";
    return null;
}

// "I love cooking" / "I can't stand mornings": the interest a player claims, and which way. Matches names and a
// few plain forms ("hike" for hiking, "dog" for dogs).
export function claimsInterest(text: string): { id: string; feel: 1 | -1 } | null {
    const t = ` ${text.toLowerCase().replace(/[‘’`]/g, "'").replace(/[^a-z' -]/g, " ").replace(/\s+/g, " ")} `;
    const hate = /\b(i|i'm|im) (really |honestly |totally )?(hate|can'?t stand|don'?t like|dislike|despise|am not into|not into|can'?t do|loathe)\b/.test(t);
    const love = /\b(i|i'm|im) (really |honestly |totally |absolutely )?(love|like|adore|enjoy|am into|into|am obsessed with|obsessed with|live for)\b/.test(t) || /\bbig fan of\b/.test(t);
    if (!hate && !love) return null;
    let best: { id: string; at: number } | null = null;
    INTERESTS.forEach((i) => {
        const forms = [i.name, i.name.replace(/^(the|a) /, ""), i.id.toLowerCase()];
        if (i.name.endsWith("s")) forms.push(i.name.replace(/s$/, ""));
        if (i.name.endsWith("ing")) forms.push(i.name.replace(/ing$/, "e"), i.name.replace(/ing$/, ""));
        forms.forEach((f) => {
            if (f.length < 3) return;
            const at = t.indexOf(` ${f} `);
            if (at >= 0 && (!best || f.length > 0)) best = !best || at < best.at ? { id: i.id, at } : best;
        });
    });
    if (!best) return null;
    return { id: (best as { id: string }).id, feel: hate ? -1 : 1 };
}

// Quick questions in the talk box (each one reads as what it asks: see asksInterests).
export const INTEREST_QUESTIONS = ["What are you into?", "What can't you stand?"];
