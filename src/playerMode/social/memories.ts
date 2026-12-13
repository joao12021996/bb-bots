import { WeekRecord } from "../history";
import { MoveRecord } from "./awards";
import { Ledger, PledgeKind } from "./promises";
import { hash01 } from "./personality";

// What a houseguest remembers someone doing to them: put them on the block, saved them with the veto, broke a
// promise, kept one, lied, backstabbed them. Read off what the season already keeps (the weeks, the promises,
// the big moves), so nothing new is saved, and every device remembers the same thing. Bots bring these up when
// you ask where you stand, in the house's gossip, and on the jury.

export type MemoryKind = "nominated" | "renominated" | "saved" | "brokePromise" | "keptPromise" | "lied" | "backstabbed";

export interface Memory {
    kind: MemoryKind;
    week: number;
    amount: number; // how much it counts: negative held against them, positive owed
    pledge?: PledgeKind; // the promise, for brokePromise and keptPromise
}

export interface MemorySource {
    history: WeekRecord[];
    ledger: Ledger;
    moves?: MoveRecord[];
    // this week, before it's in the history: who's HoH and who they nominated
    current?: { week: number; hohId?: number; nomineeIds?: number[] };
}

const WEIGHT: { [k in MemoryKind]: number } = {
    nominated: -0.3,
    renominated: -0.35,
    saved: 0.4,
    brokePromise: -0.4,
    keptPromise: 0.2,
    lied: -0.25,
    backstabbed: -0.45,
};

// Everything `fromId` remembers `aboutId` doing to them, oldest first.
export function memoriesOf(src: MemorySource, fromId: number, aboutId: number): Memory[] {
    if (fromId === aboutId) return [];
    const out: Memory[] = [];
    const add = (kind: MemoryKind, week: number, pledge?: PledgeKind) => out.push({ kind, week, amount: WEIGHT[kind], ...(pledge ? { pledge } : {}) });
    src.history.forEach((w) => {
        const first = w.firstNomineeIds || w.nomineeIds;
        if (w.hohId === aboutId && first.includes(fromId)) add("nominated", w.week);
        else if (w.hohId === aboutId && w.firstNomineeIds && w.nomineeIds.includes(fromId)) add("renominated", w.week);
        if (w.povId === aboutId && w.firstNomineeIds && w.firstNomineeIds.includes(fromId) && !w.nomineeIds.includes(fromId) && w.blockbusterId !== fromId)
            add("saved", w.week);
    });
    const cur = src.current;
    if (cur && cur.hohId === aboutId && (cur.nomineeIds || []).includes(fromId) && !src.history.some((w) => w.week === cur.week))
        add("nominated", cur.week);
    src.ledger.pledges
        .filter((p) => p.fromId === aboutId && p.toId === fromId)
        .forEach((p) => {
            if (p.status === "broken" && p.known !== false) add("brokePromise", p.week, p.kind);
            if (p.status === "kept") add("keptPromise", p.week, p.kind);
        });
    src.ledger.claims.filter((c) => c.fromId === aboutId && c.toId === fromId && c.caught).forEach((c) => add("lied", c.week));
    (src.moves || []).filter((m) => m.kind === "backstab" && m.actorId === aboutId && m.targetId === fromId).forEach((m) => add("backstabbed", m.week));
    return out.sort((a, b) => a.week - b.week);
}

// What they'd bring up: the worst thing (or the best, with `good`), the more recent the likelier when it's close.
export function standout(memories: Memory[], good: boolean): Memory | undefined {
    const pool = memories.filter((m) => (good ? m.amount > 0 : m.amount < 0));
    if (pool.length === 0) return undefined;
    const last = Math.max(...pool.map((m) => m.week));
    const score = (m: Memory) => Math.abs(m.amount) - 0.03 * (last - m.week);
    return pool.reduce((best, m) => (score(m) >= score(best) ? m : best));
}

// How much the memories still count, all together (recent ones more).
export function memoryWeight(memories: Memory[], week: number): number {
    return memories.reduce((sum, m) => sum + m.amount * Math.max(0.4, 1 - 0.1 * Math.max(0, week - m.week)), 0);
}

const PROMISE: { [k in PledgeKind]: string } = {
    safety: "safety",
    final2: "a final two",
    vote: "your vote",
    veto: "the veto",
    noVeto: "to leave the veto alone",
    power: "your secret power",
};

// The memory, said to the one who did it ("you put me on the block in week 3"), or about them, to someone else.
export function memoryText(m: Memory, who: string | null): string {
    const you = who === null;
    const s = you ? "You" : who!;
    const wk = `in week ${m.week}`;
    switch (m.kind) {
        case "nominated":
            return `${s} put me on the block ${wk}.`;
        case "renominated":
            return `${s} put me up as the replacement ${wk}.`;
        case "saved":
            return `${s} used the veto on me ${wk}.`;
        case "brokePromise":
            return `${s} promised me ${PROMISE[m.pledge || "safety"]} ${wk}, and broke it.`;
        case "keptPromise":
            return `${s} promised me ${PROMISE[m.pledge || "safety"]} ${wk}, and kept ${you ? "your" : "their"} word.`;
        case "lied":
            return `${s} lied to me ${wk}.`;
        case "backstabbed":
            return `${s} stabbed me in the back ${wk}.`;
    }
}

const STILL_BAD = ["I haven't forgotten.", "That still stings.", "I'm not over it.", "I remember these things."];
const STILL_GOOD = ["I don't forget that.", "I owe you for that.", "That meant a lot.", "I remember these things."];

// "You put me on the block in week 3. I haven't forgotten."
export function bringUp(m: Memory, key: string): string {
    const tail = m.amount < 0 ? STILL_BAD : STILL_GOOD;
    return `${memoryText(m, null)} ${tail[Math.floor(hash01(key) * tail.length)]}`;
}

// The key an apology for one memory is kept under (an apology works once for each).
export function memoryKey(fromId: number, aboutId: number, m: Memory): string {
    return `${fromId}:${aboutId}:${m.kind}:${m.week}`;
}

// What the one you hurt says when you apologize for it, and how much it helps (bitter types forgive less).
export function forgiveness(m: Memory, grudging: boolean, key: string): { text: string; amount: number } {
    const fresh = m.kind === "backstabbed" || m.kind === "brokePromise";
    const roll = hash01(key);
    if (grudging && (fresh || roll < 0.5))
        return { text: `${memoryText(m, null)} Saying sorry doesn't undo that.`, amount: 0.01 };
    if (roll < 0.35) return { text: `Week ${m.week}... okay. I appreciate you saying it.`, amount: 0.06 };
    return { text: `Thanks. That was week ${m.week}, and it hurt. But okay. Clean slate.`, amount: 0.08 };
}
