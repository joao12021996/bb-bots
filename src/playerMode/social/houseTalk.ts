import { getById, MutableGameState, nonEvictedHouseguests } from "../../model";
import { hash01 } from "./personality";
import { shiftRelationship } from "./socialActions";

// Bots talking to each other, in words: a few conversations each social block. They're real: they move how the two
// feel about each other (and about whoever they're talking about), and players nearby can overhear them.
//   bond    - two friends get closer
//   scheme  - one floats their target; the other agrees (and turns on them a little) or won't hear it
//   tension - two who don't get along clash, or one of them smooths it over
//   chat    - getting to know each other

export type HouseTalkKind = "bond" | "scheme" | "tension" | "chat";

export interface HouseTalk {
    round: number; // which social block it happened in (see ControllerHouse.finishSocialBlock)
    week: number;
    day: number;
    kind: HouseTalkKind;
    aId: number;
    bId: number;
    aboutId?: number; // a scheme's target
    agreed?: boolean; // a scheme: whether the other one went along with it
    lines: { fromId: number; text: string }[];
    heardBy: number[]; // players who overheard it
}

export const HOUSE_TALK_KEEP = 40;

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
    chatA: ["What do you miss most from home?", "Did you sleep at all last night?", "If you win this, what's the first thing you'd do?", "Who do you think's playing the hardest?"],
    chatB: ["My dog. Easily.", "Not really. Someone snores.", "Pay off my mom's house.", "Honestly? Everyone's playing harder than they look."],
};

function line(kind: keyof typeof SAY, key: string, t: string = ""): string {
    const list = SAY[kind];
    return list[Math.floor(hash01(`${key}:${kind}`) * list.length)].split("{t}").join(t);
}

// A few conversations between bots. `rand` is the season's dice; `chatty(id)` how much a bot gets around.
export function botConversations(
    gs: MutableGameState,
    humanIds: number[],
    round: number,
    day: number,
    rand: () => number,
    chatty: (id: number) => number = () => 1
): HouseTalk[] {
    const bots = nonEvictedHouseguests(gs).filter((hg) => !humanIds.includes(hg.id));
    if (bots.length < 2) return [];
    const count = Math.min(3, Math.max(1, Math.floor(bots.length / 3)));
    const out: HouseTalk[] = [];
    const used = new Set<number>();
    for (let k = 0; k < count; k++) {
        const free = bots.filter((hg) => !used.has(hg.id));
        if (free.length < 2) break;
        // the chattier ones start conversations more often
        const weights = free.map((hg) => Math.max(0.1, chatty(hg.id)));
        let r = rand() * weights.reduce((x, y) => x + y, 0);
        let ai = 0;
        while (ai < free.length - 1 && (r -= weights[ai]) > 0) ai++;
        const a = free[ai];
        const rest = free.filter((hg) => hg.id !== a.id);
        // they talk to people they have feelings about, either way, more than to strangers
        const pull = rest.map((hg) => 0.3 + Math.abs(a.relationships[hg.id] ?? 0));
        let q = rand() * pull.reduce((x, y) => x + y, 0);
        let bi = 0;
        while (bi < rest.length - 1 && (q -= pull[bi]) > 0) bi++;
        const b = rest[bi];
        used.add(a.id);
        used.add(b.id);
        const key = `${round}:${a.id}:${b.id}`;
        const ab = a.relationships[b.id] ?? 0;
        const ba = b.relationships[a.id] ?? 0;
        const talk: HouseTalk = { round, week: gs.phase, day, kind: "chat", aId: a.id, bId: b.id, lines: [], heardBy: [] };
        const target = a.hitList.find((e) => e.id !== a.id && e.id !== b.id && getById(gs, e.id) && !getById(gs, e.id).isEvicted);
        if (ab < -0.3) {
            talk.kind = "tension";
            talk.lines.push({ fromId: a.id, text: line("tensionA", key) });
            if (ba < -0.2) {
                talk.lines.push({ fromId: b.id, text: line("tensionBad", key) });
                shiftRelationship(gs, a.id, b.id, -0.03);
            } else {
                talk.lines.push({ fromId: b.id, text: line("tensionOk", key) });
                shiftRelationship(gs, a.id, b.id, 0.03);
            }
        } else if (target && ab > 0.1 && rand() < 0.55) {
            // friends talk strategy
            const t = getById(gs, target.id);
            talk.kind = "scheme";
            talk.aboutId = t.id;
            talk.lines.push({ fromId: a.id, text: line("schemeA", key, t.name) });
            const bLikes = b.relationships[t.id] ?? 0;
            if (bLikes > 0.4) {
                talk.lines.push({ fromId: b.id, text: line("schemeNo", key, t.name) });
                talk.agreed = false;
                shiftRelationship(gs, a.id, b.id, -0.02);
            } else if (bLikes < 0.1 || rand() < 0.3 + 0.4 * Math.max(0, ba)) {
                talk.lines.push({ fromId: b.id, text: line("schemeYes", key, t.name) });
                talk.agreed = true;
                shiftRelationship(gs, b.id, t.id, -0.04);
                shiftRelationship(gs, a.id, b.id, 0.02);
            } else talk.lines.push({ fromId: b.id, text: line("schemeMaybe", key, t.name) });
        } else if (ab > 0.3 && ba > 0.3) {
            talk.kind = "bond";
            talk.lines.push({ fromId: a.id, text: line("bondA", key) }, { fromId: b.id, text: line("bondB", key) });
            shiftRelationship(gs, a.id, b.id, 0.04);
        } else {
            const i = Math.floor(hash01(`${key}:topic`) * SAY.chatA.length);
            talk.lines.push({ fromId: a.id, text: SAY.chatA[i] }, { fromId: b.id, text: SAY.chatB[i] });
            shiftRelationship(gs, a.id, b.id, 0.02);
        }
        out.push(talk);
    }
    return out;
}
