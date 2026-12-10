import { getById, MutableGameState, nonEvictedHouseguests } from "../../model";
import { hash01 } from "./personality";
import { shiftRelationship } from "./socialActions";
import { common, Interests, interestLine } from "./interests";

// Bots talking to each other, in words: several conversations each social block. They're real: they move how the
// two feel about each other (and about whoever they're talking about), and players nearby can overhear them.
//   bond     - two friends get closer
//   scheme   - one floats their target; the other agrees (and turns on them a little) or won't hear it
//   tension  - two who don't get along clash, or one of them smooths it over
//   gossip   - talking about someone else, good or bad (it rubs off on the listener)
//   vote     - once the nominations are set: how they're voting
//   alliance - two allies talk about their alliance (overhear it, and you know it exists)
//   flirt    - a showmance
//   chat     - getting to know each other

export type HouseTalkKind = "bond" | "scheme" | "tension" | "gossip" | "vote" | "alliance" | "flirt" | "interest" | "chat" | "rumour";

export interface HouseTalk {
    round: number; // which social block it happened in (see ControllerHouse.finishSocialBlock)
    week: number;
    day: number;
    kind: HouseTalkKind;
    aId: number;
    bId: number;
    aboutId?: number; // who they talked about: a scheme's target, the subject of gossip, who they're voting out
    good?: boolean; // gossip: nice or nasty
    agreed?: boolean; // scheme / vote: whether the other one went along with it
    allianceId?: number; // alliance talk: which one
    // interest talk: what they talked about, and how each feels about it (1 loves, -1 can't stand, 0 neither)
    interestId?: string;
    feelings?: { a: number; b: number };
    lines: { fromId: number; text: string }[];
    heardBy: number[]; // players who overheard it
}

export interface HouseTalkContext {
    nomineeIds?: number[]; // set once the nominations are in
    hohId?: number;
    // an alliance the two are both in (the first one), if any
    sharedAlliance?: (a: number, b: number) => { id: number; name: string } | undefined;
    partner?: (id: number) => number | undefined; // showmances
    chatty?: (id: number) => number; // how much a bot gets around
    interests?: (id: number) => Interests;
    // the worst (good: false) or best thing `fromId` remembers `aboutId` doing to them, said about them
    memory?: (fromId: number, aboutId: number, good: boolean) => string | undefined;
}

export const HOUSE_TALK_KEEP = 60;

const SAY = {
    bondA: ["I'm really glad you're in here with me.", "Honestly? You're the one person I trust in here.", "You keep me sane in this house."],
    bondB: ["Same. You and me, we're good.", "I feel the same way. We look out for each other.", "If we make it to the end, I want it to be with you."],
    schemeA: ["We need to get {t} out. Soon.", "{t} has to go. I'm serious.", "I don't trust {t}. At all.", "{t} is playing everyone. We have to do something."],
    schemeYes: ["I'm with you. {t} goes.", "Finally, someone said it. {t}.", "Agreed. I've been thinking the same about {t}."],
    schemeNo: ["{t}? No. {t}'s my friend.", "Not {t}. Leave {t} out of it.", "I'm not going after {t}. Sorry."],
    schemeMaybe: ["Maybe. Let's see how the week goes.", "I hear you. I'm not there yet.", "Could be. Don't do anything stupid."],
    tensionA: ["You've been weird with me all week.", "Do you have a problem with me?", "I know you've been talking about me."],
    tensionBad: ["Maybe because I can't trust you.", "Yeah, actually. I do.", "Don't flatter yourself."],
    tensionOk: ["What? No. We're fine, I promise.", "I don't know what you heard, but it's not true.", "Okay, let's clear the air. We're good."],
    gossipGood: ["I really like {t}. Genuinely.", "{t} is one of the good ones in here.", "Have you talked to {t}? So funny.", "{t} made me breakfast this morning. Love that."],
    gossipGoodWhy: ["I won't forget it.", "That's why I've got {t}'s back.", "{t} is one of the good ones."],
    gossipBadWhy: ["I'm not over it.", "So no, I don't trust {t}.", "{t} is on my list now.", "I'll get {t} back for that."],
    gossipBad: ["{t} gets on my nerves.", "Is it just me, or is {t} fake?", "{t} talks way too much.", "I caught {t} lying again.", "Something about {t} is off."],
    agreeGood: ["Right? {t}'s great.", "Totally. I like {t} too.", "Agreed. {t}'s solid."],
    agreeBad: ["Ugh, it's not just you.", "Thank you. I thought I was the only one.", "Yeah, {t} is a lot."],
    disagree: ["Really? I think {t}'s alright.", "Hm. Not my experience with {t}.", "I don't know, {t}'s been fine with me."],
    disagreeGood: ["{t}? Watch your back with that one.", "You trust {t}? I don't.", "I wouldn't get too attached to {t}."],
    voteA: ["I'm voting {t} out.", "{t}'s going home. That's my vote.", "My vote's against {t}. Easy."],
    voteYes: ["Same here.", "Me too. {t}'s done.", "Yeah, I'm there too."],
    voteNo: ["Really? I'm keeping {t}.", "I'm not voting {t} out.", "Hm. I was going to keep {t}."],
    allianceA: ["We have to keep {t} tight this week.", "Nobody can find out about {t}.", "{t} is the only thing keeping us safe."],
    allianceB: ["I know. We stick together, we're fine.", "Agreed. Nobody hears a word.", "As long as nobody flips, we run this house."],
    flirtA: ["You look really good today.", "Come sit with me later?", "Best part of my day is talking to you."],
    flirtB: ["Stop it. You're making me blush.", "Only if you save me a spot.", "Same. Don't tell anyone."],
    shrug: ["Huh. Never really thought about it.", "Fair enough.", "I can see that.", "Oh yeah? Tell me more."],
    chatA: [
        "What do you miss most from home?",
        "Did you sleep at all last night?",
        "If you win this, what's the first thing you'd do?",
        "Who do you think's playing the hardest?",
        "What are we doing for dinner?",
        "Was that comp brutal or was it just me?",
        "Do you think they can hear us right now?",
        "What day even is it?",
    ],
    chatB: [
        "My dog. Easily.",
        "Not really. Someone snores.",
        "Pay off my mom's house.",
        "Honestly? Everyone's playing harder than they look.",
        "Not slop. Please not slop.",
        "Brutal. My legs are still shaking.",
        "Always. Wave to the cameras.",
        "No idea. Every day's the same in here.",
    ],
};

function line(kind: keyof typeof SAY, key: string, t: string = ""): string {
    const list = SAY[kind];
    return list[Math.floor(hash01(`${key}:${kind}`) * list.length)].split("{t}").join(t);
}

function pickWeighted<T>(items: T[], weight: (x: T) => number, rand: () => number): T {
    const w = items.map((x) => Math.max(0.01, weight(x)));
    let r = rand() * w.reduce((x, y) => x + y, 0);
    let i = 0;
    while (i < items.length - 1 && (r -= w[i]) > 0) i++;
    return items[i];
}

// Several conversations between bots. `rand` is the season's dice.
export function botConversations(
    gs: MutableGameState,
    humanIds: number[],
    round: number,
    day: number,
    rand: () => number,
    ctx: HouseTalkContext = {}
): HouseTalk[] {
    const bots = nonEvictedHouseguests(gs).filter((hg) => !humanIds.includes(hg.id));
    if (bots.length < 2) return [];
    const chatty = ctx.chatty || (() => 1);
    const count = Math.min(5, Math.max(2, Math.floor(bots.length / 2)));
    const noms = (ctx.nomineeIds || []).filter((id) => getById(gs, id) && !getById(gs, id).isEvicted);
    const out: HouseTalk[] = [];
    const busy = new Map<number, number>(); // a bot can be in two conversations a block, not more
    for (let k = 0; k < count; k++) {
        const free = bots.filter((hg) => (busy.get(hg.id) || 0) < 2);
        if (free.length < 2) break;
        const a = pickWeighted(free, (hg) => chatty(hg.id), rand);
        const rest = free.filter((hg) => hg.id !== a.id);
        // they talk to people they have feelings about, either way, more than to strangers; and to their showmance
        const love = ctx.partner ? ctx.partner(a.id) : undefined;
        const b = pickWeighted(rest, (hg) => 0.3 + Math.abs(a.relationships[hg.id] ?? 0) + (hg.id === love ? 1.5 : 0), rand);
        if (out.some((t) => (t.aId === a.id && t.bId === b.id) || (t.aId === b.id && t.bId === a.id))) continue;
        busy.set(a.id, (busy.get(a.id) || 0) + 1);
        busy.set(b.id, (busy.get(b.id) || 0) + 1);
        const key = `${round}:${k}:${a.id}:${b.id}`;
        const ab = a.relationships[b.id] ?? 0;
        const ba = b.relationships[a.id] ?? 0;
        const talk: HouseTalk = { round, week: gs.phase, day, kind: "chat", aId: a.id, bId: b.id, lines: [], heardBy: [] };
        const say = (fromId: number, text: string) => talk.lines.push({ fromId, text });
        const target = a.hitList.find((e) => e.id !== a.id && e.id !== b.id && getById(gs, e.id) && !getById(gs, e.id).isEvicted);
        const shared = ctx.sharedAlliance ? ctx.sharedAlliance(a.id, b.id) : undefined;
        const voters = noms.length >= 2 && !noms.includes(a.id) && a.id !== ctx.hohId;
        if (ab < -0.3) {
            talk.kind = "tension";
            say(a.id, line("tensionA", key));
            if (ba < -0.2) {
                say(b.id, line("tensionBad", key));
                shiftRelationship(gs, a.id, b.id, -0.03);
            } else {
                say(b.id, line("tensionOk", key));
                shiftRelationship(gs, a.id, b.id, 0.03);
            }
        } else if (love === b.id && rand() < 0.6) {
            talk.kind = "flirt";
            say(a.id, line("flirtA", key));
            say(b.id, line("flirtB", key));
            shiftRelationship(gs, a.id, b.id, 0.03);
        } else if (shared && rand() < 0.35) {
            talk.kind = "alliance";
            talk.allianceId = shared.id;
            say(a.id, line("allianceA", key, shared.name));
            say(b.id, line("allianceB", key));
            shiftRelationship(gs, a.id, b.id, 0.02);
        } else if (voters && ab > -0.1 && rand() < 0.45) {
            // how they're voting: the nominee they like less
            const out_ = noms.reduce((x, y) => ((a.relationships[x] ?? 0) <= (a.relationships[y] ?? 0) ? x : y));
            const t = getById(gs, out_);
            talk.kind = "vote";
            talk.aboutId = t.id;
            say(a.id, line("voteA", key, t.name));
            const bCanVote = !noms.includes(b.id) && b.id !== ctx.hohId;
            const bOut = bCanVote ? noms.reduce((x, y) => ((b.relationships[x] ?? 0) <= (b.relationships[y] ?? 0) ? x : y)) : undefined;
            talk.agreed = bOut === t.id;
            say(b.id, line(bOut === undefined ? "schemeMaybe" : talk.agreed ? "voteYes" : "voteNo", key, t.name));
        } else if (target && ab > 0.1 && rand() < 0.4) {
            // friends talk strategy
            const t = getById(gs, target.id);
            talk.kind = "scheme";
            talk.aboutId = t.id;
            say(a.id, line("schemeA", key, t.name));
            const bLikes = b.relationships[t.id] ?? 0;
            if (bLikes > 0.4) {
                say(b.id, line("schemeNo", key, t.name));
                talk.agreed = false;
                shiftRelationship(gs, a.id, b.id, -0.02);
            } else if (bLikes < 0.1 || rand() < 0.3 + 0.4 * Math.max(0, ba)) {
                say(b.id, line("schemeYes", key, t.name));
                talk.agreed = true;
                shiftRelationship(gs, b.id, t.id, -0.04);
                shiftRelationship(gs, a.id, b.id, 0.02);
            } else say(b.id, line("schemeMaybe", key, t.name));
        } else if (ab > 0.3 && ba > 0.3 && rand() < 0.5) {
            talk.kind = "bond";
            say(a.id, line("bondA", key));
            say(b.id, line("bondB", key));
            shiftRelationship(gs, a.id, b.id, 0.04);
        } else if (rand() < 0.6) {
            // gossip about someone else (players included): whoever a has strong feelings about
            const others = nonEvictedHouseguests(gs).filter((hg) => hg.id !== a.id && hg.id !== b.id);
            if (others.length === 0) continue;
            const c = pickWeighted(others, (hg) => 0.15 + Math.abs(a.relationships[hg.id] ?? 0), rand);
            const aFeels = a.relationships[c.id] ?? 0;
            const bFeels = b.relationships[c.id] ?? 0;
            const good = aFeels > 0.05 || (aFeels > -0.05 && rand() < 0.5);
            talk.kind = "gossip";
            talk.aboutId = c.id;
            talk.good = good;
            // with a reason, if they have one: "Theo put me on the block in week 3."
            const why = ctx.memory && rand() < 0.7 ? ctx.memory(a.id, c.id, good) : undefined;
            say(a.id, why ? `${why} ${line(good ? "gossipGoodWhy" : "gossipBadWhy", key, c.name)}` : line(good ? "gossipGood" : "gossipBad", key, c.name));
            const agrees = good ? bFeels > -0.1 : bFeels < 0.2;
            say(b.id, line(agrees ? (good ? "agreeGood" : "agreeBad") : good ? "disagreeGood" : "disagree", key, c.name));
            talk.agreed = agrees;
            // it rubs off: a friend's opinion carries more
            if (agrees || ba > 0.2) shiftRelationship(gs, b.id, c.id, (good ? 0.02 : -0.02) * (ba > 0.2 ? 1.5 : 1));
            shiftRelationship(gs, a.id, b.id, agrees ? 0.02 : -0.01);
        } else if (ctx.interests && rand() < 0.75) {
            // what they're into: a shared love (or hate) brings them together, a clash doesn't
            const ia = ctx.interests(a.id);
            const ib = ctx.interests(b.id);
            const c = common(ia, ib);
            const feel = (x: Interests, id: string) => (x.likes.includes(id) ? 1 : x.dislikes.includes(id) ? -1 : 0);
            let id: string;
            if (c.likes.length > 0 && rand() < 0.7) id = c.likes[Math.floor(rand() * c.likes.length)];
            else if (c.clashes.length > 0 && rand() < 0.5) id = c.clashes[Math.floor(rand() * c.clashes.length)].id;
            else if (c.dislikes.length > 0 && rand() < 0.5) id = c.dislikes[Math.floor(rand() * c.dislikes.length)];
            else {
                const own = [...ia.likes, ...ia.dislikes];
                id = own[Math.floor(rand() * own.length)];
            }
            const fa = feel(ia, id);
            const fb = feel(ib, id);
            talk.kind = "interest";
            talk.interestId = id;
            talk.feelings = { a: fa, b: fb };
            // whoever cares opens; if a doesn't, b does
            const [first, second, f1, f2] = fa !== 0 ? [a, b, fa, fb] : [b, a, fb, fa];
            say(first.id, interestLine(f1 > 0 ? "love" : "hate", id, `${key}:1`));
            if (f2 === f1) say(second.id, interestLine(f1 > 0 ? "shared" : "sharedHate", id, `${key}:2`));
            else if (f2 === -f1) say(second.id, interestLine(f1 > 0 ? "clashHate" : "clashLove", id, `${key}:2`));
            else say(second.id, SAY.shrug[Math.floor(hash01(`${key}:shrug`) * SAY.shrug.length)]);
            shiftRelationship(gs, a.id, b.id, f1 === f2 ? (f1 > 0 ? 0.05 : 0.035) : f2 === -f1 ? -0.03 : 0.01);
        } else {
            const i = Math.floor(hash01(`${key}:topic`) * SAY.chatA.length);
            say(a.id, SAY.chatA[i]);
            say(b.id, SAY.chatB[i]);
            shiftRelationship(gs, a.id, b.id, 0.02);
        }
        out.push(talk);
    }
    return out;
}
