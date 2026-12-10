import { hash01 } from "./personality";

// The alliance group chat: during alliance time, members talk it over. Free (no actions): say all you want.
// Bots weigh in on who should go, share what they know about the rest of the house (who's working together, who's
// after whom), react to pitches, and talk among themselves.

export interface ChatLine {
    fromId: number; // a houseguest, or -1: what happened
    text: string;
    day: number;
}

export interface AllianceChat {
    key: string; // the alliance-time block the bots last opened the conversation in
    lines: ChatLine[];
    pitched?: string[]; // "bot:target", for this block: a bot hears a pitch about someone once
    asked?: string[]; // "kind:about", for this block: asked twice, the same people don't repeat themselves
}

export const CHAT_KEEP = 80;
export const ALLIANCE_CHAT_MAX = 200;

export type GroupIntent =
    | { kind: "pick" } // who should we go after?
    | { kind: "vote" } // how is everyone voting?
    | { kind: "alliances" } // who's working with whom out there?
    | { kind: "targets"; aboutId?: number } // who's X after (or, who's after us)?
    | { kind: "pitch"; targetId: number } // we should get X out
    | { kind: "opinion"; aboutId: number } // what do you all think of X?
    | { kind: "power" } // anyone got a secret power?
    | { kind: "chat" };

export const ALLIANCE_SUGGESTIONS = [
    "Who should we go after?",
    "Who's coming after us?",
    "What other alliances are out there?",
    "How's everyone voting?",
];

export function readGroupMessage(raw: string, mentioned: number[]): GroupIntent {
    const t = raw
        .toLowerCase()
        .replace(/[‘’`]/g, "'")
        .replace(/\s+/g, " ")
        .trim();
    const about = mentioned[0];
    if (/\b(secret )?powers?\b|advantage|hidden immunity/.test(t) && !/\bveto\b/.test(t)) return { kind: "power" };
    if (/alliances?|working (together|with)|teamed up|team up|sides\b|groups?\b|who('?s| is) (close|tight|together)|close with each other/.test(t))
        return { kind: "alliances" };
    if (/\bvot(e|es|ing)\b/.test(t) && /\b(who|how|what|which|everyone|y'?all|you guys)\b/.test(t)) return { kind: "vote" };
    if (/who('?s| is| are)? .{0,20}\b(coming after|after|targeting|gunning for|going after|want(s|ing)? .{0,10}out)\b.{0,10}\b(us|me|we)\b/.test(t))
        return { kind: "targets" };
    if (about !== undefined) {
        if (/\b(who|what)\b.{0,30}\b(target|after|going after|coming for|gunning|want(s)? (out|gone)|nominat|put(ting)? up)/.test(t))
            return { kind: "targets", aboutId: about };
        if (
            /evict|get .{0,20}\bout\b|\btarget|backdoor|nominat|put .{0,15}\bup\b|go(ing)? after|vote .{0,20}\bout\b|send .{0,20}\bhome|threat|(has|have|needs?|got|gotta) to go|gotta go|get rid of|take .{0,10}\bout\b|can'?t (be )?trust|snake|dangerous/.test(
                t
            )
        )
            return { kind: "pitch", targetId: about };
        return { kind: "opinion", aboutId: about };
    }
    if (/\bwho\b.{0,30}\b(should|do|are|we)\b.{0,30}\b(go after|target|evict|nominat|put up|go up|vote out|send home|get out)|our target|the target|plan\b/.test(t))
        return { kind: "pick" };
    return { kind: "chat" };
}

const LINES = {
    pick: ["I say {a}.", "{a}. It's time.", "Honestly? {a}.", "I'd go after {a}.", "{a} has to go."],
    // the nominations are in, but the one they want out isn't on the block
    pickBackdoor: ["If the veto gets used, {a} goes up.", "Neither of them. I'd backdoor {a}.", "Honestly? {a}, if we can get them on the block."],
    pickOtherBackdoor: ["I'd rather backdoor {a}.", "If the veto comes off, I want {a} up there, {b}.", "I hear you, {b}, but I'd put {a} up if we get the chance."],
    pickNone: ["I don't have anyone yet.", "I could go either way this week.", "No strong feelings yet. You tell me."],
    pickAgree: ["Same. {a}.", "Agreed, {a}.", "I'm with {b} on that. {a}.", "{a} works for me."],
    pickOther: ["I'd rather go after {a}.", "Not sure about that. What about {a}?", "I hear you, {b}, but {a} worries me more."],
    vote: ["I'm voting {a} out.", "{a}. Easy.", "My vote's going against {a}."],
    voteUndecided: ["Honestly? Either way. I'll go with the house.", "I don't mind which. Tell me who and I'm there.", "No strong feelings. Whatever we decide."],
    voteFollow: ["I'm with {b}. {a}.", "{b} asked me to, so {a}.", "I didn't care either way, so {a}, like {b} wanted."],
    pitchFollow: ["I don't mind either way. If you want {a} out, I'm with you.", "Fine by me. {a} it is.", "I had no preference. {a}, then."],
    voteNoNoms: ["Nobody's even on the block yet.", "Let's see who goes up first."],
    voteSelf: ["I'm on the block, so... keep me, please.", "I can't vote, I'm up there. I need you all."],
    voteHoh: ["I don't vote unless it's a tie.", "HoH doesn't vote. Unless it's a tie."],
    alliance: ["I'm pretty sure {a} have something going.", "Watch {a}. They're working together, I'd bet on it.", "{a}. That's an alliance, trust me."],
    pair: ["{a} and {b} are always together.", "Have you seen {a} and {b}? Joined at the hip.", "{a} and {b} are close. Too close."],
    allianceNone: ["I haven't noticed anything. Yet.", "No idea. Everyone's keeping it quiet.", "I've got nothing on that."],
    targetOf: ["{a} wants {b} out. I heard it myself.", "From what I've heard, {a}'s after {b}.", "{a}'s gunning for {b}."],
    targetUs: ["{a} is coming after {b}. Be careful.", "Heads up: {a} has {b} in their sights.", "{a} wants {b} gone. I'd watch that."],
    targetNone: ["No idea who they're after.", "They haven't said a word to me.", "Couldn't tell you."],
    targetsUsNone: ["Nobody's said anything to me about us.", "I think we're under the radar for now."],
    pitchYes: ["Yeah. {a} has to go.", "I've been thinking the same about {a}.", "You're right. {a}'s a problem.", "Okay, you've convinced me. {a}."],
    pitchNo: ["{a}? I don't see it.", "Not {a}. Not yet.", "I like {a}, honestly.", "I'm not there on {a}."],
    pitchMember: ["{a}? They're one of us!", "Whoa. {a} is in this alliance.", "We don't turn on our own. Right?"],
    opLike: ["I like {a}.", "{a}'s fine by me.", "{a}'s been good to me."],
    opMeh: ["{a}? Hard to read.", "Don't know {a} that well.", "{a}'s... there."],
    opDislike: ["I don't trust {a}.", "{a} gets on my nerves.", "Not a fan of {a}."],
    power: ["If anyone here had one, I'd hope we'd share.", "Not me. Somebody's got one though.", "Wouldn't we all like to know."],
    chat: ["Ha. True.", "Okay, focus. Who's going?", "Love you guys.", "We've got this.", "Let's not get sloppy.", "Mm-hm."],
    open: ["Okay, quick. Who are we thinking?", "Let's figure this out before anyone notices we're gone.", "Alright, we need a plan."],
};

export type ChatLineKind = keyof typeof LINES;

export function chatLine(kind: ChatLineKind, key: string, a: string = "", b: string = ""): string {
    const list = LINES[kind];
    return list[Math.floor(hash01(`${key}:${kind}`) * list.length)]
        .split("{a}")
        .join(a)
        .split("{b}")
        .join(b);
}

// "A, B and C"
export function nameList(names: string[]): string {
    if (names.length <= 1) return names.join("");
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
