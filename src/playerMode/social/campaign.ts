import { getById, getSocial, getPersuasion, MutableGameState, nonEvictedHouseguests } from "../../model";
import { rng } from "../../utils";
import { shiftRelationship, socialFactor } from "./relationships";
import { addClaim, adjustReputation, belief, final2Partners, hasFinal2, Ledger, LedgerNews, pledge, shiftTrust } from "./promises";
import { SocialOutcome } from "./socialActions";

// Working the vote: nominees campaign (deals, pity, throwing the other nominee under the bus), everyone
// says things that may or may not be true, counts votes (bots may lie about theirs), and after a rogue vote,
// tries to pin it on someone else.

function rand(): number {
    return Math.abs(rng().randomFloat());
}

function clamp(n: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, n));
}

// "I'm voting to evict X." Told to a nominee who isn't X, it's also a promise not to vote them out.
export function tellVote(
    gs: MutableGameState,
    ledger: Ledger,
    speakerId: number,
    listenerId: number,
    aboutId: number,
    nomineeIds: number[],
    week: number,
    listenerVote?: number // who the listener means to vote out, if they have a vote
): SocialOutcome {
    const listener = getById(gs, listenerId);
    const about = getById(gs, aboutId);
    const toNominee = nomineeIds.includes(listenerId);
    addClaim(ledger, { kind: "vote", fromId: speakerId, toId: listenerId, aboutId, week, pledged: toNominee });
    const trust = belief(ledger, listenerId, speakerId);
    if (toNominee) {
        pledge(ledger, "vote", speakerId, listenerId, week);
        shiftRelationship(gs, speakerId, listenerId, 0.08 * trust);
        return { text: `You told ${listener.name} you're voting to evict ${about.name}. ${listener.name} is counting on your vote now.`, good: true };
    }
    const feels = listener.relationships[aboutId];
    // how they feel about the other nominee(s): liking both the same makes it a tough call, not an insult
    const others = nomineeIds.filter((id) => id !== aboutId && id !== listenerId).map((id) => listener.relationships[id]);
    const otherFeels = others.length > 0 ? Math.max(...others) : -1;
    if (listenerVote === aboutId) {
        // they were going that way anyway
        shiftRelationship(gs, speakerId, listenerId, 0.04 * trust);
        return {
            text:
                feels > 0.4
                    ? `${listener.name} sighed. They like ${about.name} too, but they didn't argue.`
                    : `${listener.name} didn't push back. Sounds like you're on the same page.`,
            good: true,
        };
    }
    if (feels > 0.4 && feels > otherFeels + 0.15) {
        shiftRelationship(gs, speakerId, listenerId, -0.04);
        return { text: `${listener.name} is close with ${about.name} and didn't love hearing that.`, good: false };
    }
    if (feels > 0.4) {
        shiftRelationship(gs, speakerId, listenerId, 0.01 * trust);
        return { text: `${listener.name} likes both nominees. It's a tough one for them, but they get it.`, good: true };
    }
    shiftRelationship(gs, speakerId, listenerId, (feels < -0.2 ? 0.06 : 0.02) * trust);
    return {
        text: feels < -0.2 ? `${listener.name} is glad to hear it: ${about.name} has to go.` : `${listener.name} nodded and filed that away.`,
        good: true,
    };
}

// The HoH tells someone who the real target is. Whoever trusts the HoH turns on the target a little.
export function tellTarget(
    gs: MutableGameState,
    ledger: Ledger,
    hohId: number,
    listenerId: number,
    aboutId: number,
    week: number,
    nomineeIds: number[] = []
): SocialOutcome {
    const listener = getById(gs, listenerId);
    const about = getById(gs, aboutId);
    addClaim(ledger, { kind: "target", fromId: hohId, toId: listenerId, aboutId, week });
    // telling a nominee the *other* nominee is the target: that's good news for them, close friend or not
    if (nomineeIds.includes(listenerId) && nomineeIds.includes(aboutId) && listenerId !== aboutId) {
        const believes = belief(ledger, listenerId, hohId);
        shiftRelationship(gs, hohId, listenerId, 0.06 * believes);
        const close = listener.relationships[aboutId] > 0.4;
        return {
            text: close
                ? `${listener.name} is relieved it isn't them, even if they hate to see ${about.name} go.`
                : `${listener.name} is relieved: ${about.name} is the target, not them.`,
            good: true,
        };
    }
    if (listener.relationships[aboutId] > 0.4) {
        shiftRelationship(gs, hohId, listenerId, -0.05);
        return { text: `${listener.name} is close with ${about.name}, and now knows you're after them.`, good: false };
    }
    const believes = belief(ledger, listenerId, hohId);
    shiftRelationship(gs, hohId, listenerId, 0.04 * believes);
    // they only act on it if they believe it
    if (listener.relationships[hohId] > 0.1 && believes >= 0.8)
        shiftRelationship(gs, listenerId, aboutId, -0.05 * socialFactor(getById(gs, hohId)) * believes);
    return { text: `You let ${listener.name} in on it: ${about.name} is the target. ${listener.name} appreciated being trusted.`, good: true };
}

// A nominee's pity pitch: works on friends and softies, annoys everyone else.
export function pityPitch(gs: MutableGameState, nomineeId: number, voterId: number): SocialOutcome {
    const voter = getById(gs, voterId);
    const nominee = getById(gs, nomineeId);
    const p = clamp(0.3 + 0.45 * voter.relationships[nomineeId] + 0.02 * getSocial(voter), 0.05, 0.85);
    if (rand() < p) {
        shiftRelationship(gs, nomineeId, voterId, 0.08 * socialFactor(nominee));
        return { text: `${voter.name} gave you a hug. They don't want to see you go.`, good: true };
    }
    shiftRelationship(gs, nomineeId, voterId, -0.02);
    return { text: `${voter.name} listened politely, but it didn't move them.`, good: false };
}

// A nominee offers a deal: "vote to keep me, and you're safe if I win HoH next week."
export function offerVoteDeal(gs: MutableGameState, ledger: Ledger, nomineeId: number, voterId: number, week: number): SocialOutcome {
    const voter = getById(gs, voterId);
    const nominee = getById(gs, nomineeId);
    const p = clamp((0.3 + 0.5 * voter.relationships[nomineeId]) * socialFactor(nominee) * belief(ledger, voterId, nomineeId), 0.05, 0.9);
    if (rand() < p) {
        pledge(ledger, "vote", voterId, nomineeId, week);
        pledge(ledger, "safety", nomineeId, voterId, week + 1);
        shiftRelationship(gs, nomineeId, voterId, 0.05);
        return { text: `${voter.name} shook on it: their vote to keep you, for safety if you win HoH next week.`, good: true };
    }
    shiftRelationship(gs, nomineeId, voterId, -0.02);
    return { text: `${voter.name} won't commit their vote.`, good: false };
}

// "Let's go to the final 2 together." Bots who already have a final-two deal rarely take a second one.
export function offerFinal2(gs: MutableGameState, ledger: Ledger, fromId: number, botId: number, week: number): SocialOutcome {
    const bot = getById(gs, botId);
    const from = getById(gs, fromId);
    if (hasFinal2(ledger, fromId, botId)) return { text: `You and ${bot.name} already have a final-two deal.`, good: true };
    const taken = final2Partners(ledger, botId).length > 0;
    const p = clamp((0.2 + 0.7 * bot.relationships[fromId]) * socialFactor(from) * belief(ledger, botId, fromId) * (taken ? 0.25 : 1), 0.03, 0.9);
    if (rand() < p) {
        acceptFinal2(gs, ledger, fromId, botId, week);
        return { text: `${bot.name} is in: it's the two of you to the end.`, good: true };
    }
    shiftRelationship(gs, fromId, botId, -0.03);
    return { text: taken ? `${bot.name} hesitated. Maybe they already promised someone else.` : `${bot.name} isn't ready to make that promise.`, good: false };
}

export function acceptFinal2(gs: MutableGameState, ledger: Ledger, a: number, b: number, week: number) {
    pledge(ledger, "final2", a, b, week);
    pledge(ledger, "final2", b, a, week);
    shiftRelationship(gs, a, b, 0.1);
}

// Asked how they'll vote, a bot usually tells the truth. It lies to a nominee it's voting out (who wants
// that conversation?), and sometimes to people it doesn't like.
export function answerVoteQuestion(
    gs: MutableGameState,
    askerId: number,
    voterId: number,
    intended: number,
    nomineeIds: number[],
    lieMult: number = 1
): { said: number; lied: boolean } {
    const voter = getById(gs, voterId);
    const rel = voter.relationships[askerId];
    const others = nomineeIds.filter((id) => id !== intended);
    if (others.length === 0) return { said: intended, lied: false };
    let p = rel < -0.3 ? 0.25 : 0.05;
    if (intended === askerId) p = clamp(0.55 + 0.03 * getPersuasion(voter) - 0.25 * rel, 0.2, 0.85);
    if (rand() >= Math.min(0.95, p * lieMult)) return { said: intended, lied: false };
    const lie = others.find((id) => id !== askerId) ?? others[0];
    return { said: lie, lied: true };
}

// After a rogue vote, the nominee who survived it wants to know who cast it. Pin it on someone else,
// or keep quiet and hope nobody figures it out.
export function blameVote(
    gs: MutableGameState,
    ledger: Ledger,
    voterId: number,
    targetId: number,
    scapegoatId: number | null
): { text: string; good: boolean; news: LedgerNews[] } {
    const voter = getById(gs, voterId);
    const target = getById(gs, targetId);
    if (scapegoatId === null) {
        const found = rand() < clamp(0.4 - 0.03 * getPersuasion(voter), 0.1, 0.4);
        if (!found) return { text: `You kept quiet. ${target.name} never figured out it was you.`, good: true, news: [] };
        shiftRelationship(gs, voterId, targetId, -0.15);
        return {
            text: `${target.name} figured out the vote against them was yours.`,
            good: false,
            news: [{ toIds: [targetId], text: `🗳️ You figured it out: ${voter.name} voted against you.` }],
        };
    }
    const goat = getById(gs, scapegoatId);
    const p = clamp(
        0.25 + 0.05 * getPersuasion(voter) + 0.25 * Math.max(0, -target.relationships[scapegoatId]) + 0.15 * target.relationships[voterId],
        0.05,
        0.9
    ) * belief(ledger, targetId, voterId);
    if (rand() < p) {
        shiftRelationship(gs, targetId, scapegoatId, -0.25);
        return {
            text: `${target.name} believes you: they think ${goat.name} cast that vote.`,
            good: true,
            news: [{ toIds: [scapegoatId], text: `🗳️ ${target.name} is convinced you voted against them.` }],
        };
    }
    shiftRelationship(gs, voterId, targetId, -0.25);
    shiftRelationship(gs, voterId, scapegoatId, -0.15);
    adjustReputation(ledger, voterId, -0.75);
    shiftTrust(ledger, targetId, voterId, -0.3);
    shiftTrust(ledger, scapegoatId, voterId, -0.25);
    return {
        text: `${target.name} didn't buy it, and now knows the vote was yours. ${goat.name} heard you tried to pin it on them.`,
        good: false,
        news: [
            { toIds: [targetId], text: `🗳️ ${voter.name} voted against you, then tried to pin it on ${goat.name}.` },
            { toIds: [scapegoatId], text: `🗳️ ${voter.name} tried to pin their vote against ${target.name} on you.` },
        ],
    };
}

// Bots who notice a lone vote against them spread a rumor about who cast it. Right, more often than not.
export function rumorFor(gs: MutableGameState, targetId: number, voterIds: number[], realId: number): number {
    const candidates = voterIds.filter((id) => id !== realId && !getById(gs, id).isEvicted);
    if (candidates.length === 0 || rand() < 0.6) return realId;
    const target = getById(gs, targetId);
    return [...candidates].sort((a, b) => target.relationships[a] - target.relationships[b])[0];
}

export type DealApproach =
    | { kind: "final2"; fromId: number }
    | { kind: "votePlea"; fromId: number }
    | { kind: "voteAsk"; fromId: number; targetId: number }
    | { kind: "throwAsk"; fromId: number; role: "hoh" | "veto" };

// "Vote out X with me": a bot weighs it up. It goes along with someone it likes and trusts, an ally most of all,
// and more easily if it didn't like X anyway; never against someone it's close to. A yes is a promise (a vote
// pledge not to vote out the other nominees), kept as often as the bot keeps its word. A bot asked to vote out its
// own target (say, the one it pitched to you) nearly always says yes.
export function askForVote(gs: MutableGameState, ledger: Ledger, actorId: number, botId: number, targetId: number, nomineeIds: number[], week: number, ally: boolean): SocialOutcome {
    const bot = getById(gs, botId);
    const actor = getById(gs, actorId);
    const target = getById(gs, targetId);
    if (!nomineeIds.includes(targetId)) return { text: `${target.name} isn't on the block.`, good: false };
    const others = nomineeIds.filter((id) => id !== targetId);
    // how much it already leans against the target, compared with the other nominees
    const lean = Math.min(...others.map((id) => bot.relationships[id])) - bot.relationships[targetId];
    // already their own target (it's who their hit list, which decides their vote, puts first of the nominees): they've
    // no reason to refuse, only to keep it from someone they don't trust
    const rank = (id: number) => {
        const i = bot.hitList.findIndex((e) => e.id === id);
        return i < 0 ? Infinity : i;
    };
    const theirTarget = bot.hitList.length > 0 && others.every((id) => rank(targetId) < rank(id));
    const p = theirTarget
        ? clamp((0.85 + 0.3 * bot.relationships[actorId] + (ally ? 0.1 : 0)) * belief(ledger, botId, actorId), 0.5, 0.97)
        : clamp((0.25 + 0.5 * bot.relationships[actorId] + (ally ? 0.2 : 0) + 0.5 * lean) * socialFactor(actor) * belief(ledger, botId, actorId), 0.05, 0.9);
    if ((!theirTarget && bot.relationships[targetId] > 0.5) || rand() >= p) {
        shiftRelationship(gs, actorId, botId, -0.02);
        return { text: `${bot.name} wouldn't say how they're voting.`, good: false };
    }
    others.forEach((id) => pledge(ledger, "vote", botId, id, week));
    shiftRelationship(gs, actorId, botId, 0.03);
    return {
        text: theirTarget ? `${bot.name} was already going after ${target.name}: you've got their vote.` : `${bot.name} is with you: they'll vote out ${target.name}.`,
        good: true,
    };
}

// Just saved with the veto, a houseguest is asked for a favour on the spot: safety next week (if they win HoH), a
// final two, or their vote this week (to evict `targetId`, still on the block: the promise is made once the replacement
// nominee's named, see the controller). Most say yes (they owe you), but a promise is only as good as whoever made it:
// they might break it. `gift`: no favour asked, and they appreciate it all the more.
export type VetoFavour = "safety" | "final2" | "vote" | "gift";
export function askVetoFavour(
    gs: MutableGameState,
    ledger: Ledger,
    saverId: number,
    savedId: number,
    favour: VetoFavour,
    week: number,
    targetId?: number
): { text: string; yes: boolean } {
    const saved = getById(gs, savedId);
    if (favour === "gift") {
        shiftRelationship(gs, saverId, savedId, 0.1);
        return { text: `🎁 You didn't ask ${saved.name} for anything. They won't forget it.`, yes: true };
    }
    // voting out someone they like is a harder ask
    const likesTarget = favour === "vote" && targetId !== undefined ? Math.max(0, saved.relationships[targetId] ?? 0) : 0;
    const p = clamp(0.75 + 0.3 * (saved.relationships[saverId] ?? 0) - 0.6 * likesTarget, 0.2, 0.97);
    const what = favour === "safety" ? "you safety" : favour === "final2" ? "a final two" : `to vote out ${getById(gs, targetId!).name}`;
    if (rand() >= p) {
        shiftRelationship(gs, saverId, savedId, 0.02);
        return { text: `🤷 ${saved.name} thanked you, but wouldn't promise ${what}.`, yes: false };
    }
    if (favour === "safety") {
        pledge(ledger, "safety", savedId, saverId, week + 1);
        return { text: `🤝 ${saved.name} promised: you're safe if they win HoH next week.`, yes: true };
    }
    if (favour === "vote") return { text: `🤝 ${saved.name} promised ${what} this week.`, yes: true };
    pledge(ledger, "final2", savedId, saverId, week);
    return { text: `🤝 ${saved.name} promised to take you to the final two.`, yes: true };
}

// What a veto deal trades for the veto: safety (if the one promising wins HoH next week), or a final two.
export type VetoTrade = "safety" | "final2";

// `fromId` promises `toId` a veto trade. Returns the pledges it made (to call off if the veto promise is broken).
export function promiseTrade(gs: MutableGameState, ledger: Ledger, fromId: number, toId: number, trade: VetoTrade, week: number): number[] {
    if (trade === "safety") return [pledge(ledger, "safety", fromId, toId, week + 1).id];
    if (hasFinal2(ledger, fromId, toId)) return [];
    const ids = [pledge(ledger, "final2", fromId, toId, week).id, pledge(ledger, "final2", toId, fromId, week).id];
    shiftRelationship(gs, fromId, toId, 0.1);
    return ids;
}

export function tradeText(trade: VetoTrade): string {
    return trade === "safety" ? "safety if they win HoH next week" : "a final two";
}

// The veto holder asks for something in return before promising the veto (or, to the HoH, to leave it alone).
// Whoever's asking needs it, so most say yes; a final two is a bigger ask, more so for someone who's already
// promised one to somebody else. No deal: the holder's free to do as they please.
export function bargainForVeto(
    gs: MutableGameState,
    ledger: Ledger,
    holderId: number,
    askerId: number,
    trade: VetoTrade,
    week: number
): { text: string; yes: boolean; pledgeIds: number[] } {
    const asker = getById(gs, askerId);
    const rel = asker.relationships[holderId] ?? 0;
    const taken = trade === "final2" && final2Partners(ledger, askerId).some((id) => id !== holderId);
    const p = clamp((trade === "safety" ? 0.8 : 0.55) + 0.3 * rel - (taken ? 0.35 : 0), 0.1, 0.95);
    if (rand() >= p) {
        shiftRelationship(gs, holderId, askerId, -0.03);
        return { text: `🙅 ${asker.name} wouldn't promise you ${tradeText(trade)}. No deal.`, yes: false, pledgeIds: [] };
    }
    return { text: `🤝 ${asker.name} promised you ${tradeText(trade)}. It's a deal.`, yes: true, pledgeIds: promiseTrade(gs, ledger, askerId, holderId, trade, week) };
}

// How much it stings to ask the veto holder for help, get no deal, and then not get it: friends, and allies most of
// all, take it personally.
export function vetoSnub(gs: MutableGameState, askerId: number, holderId: number, allies: boolean): number {
    const rel = getById(gs, askerId).relationships[holderId] ?? 0;
    const hurt = 0.04 + (allies ? 0.08 : 0) + 0.08 * Math.max(0, rel);
    shiftRelationship(gs, askerId, holderId, -hurt);
    return hurt;
}

// "Throw the next comp for me": a favour, so a yes means the asker owes them safety next week. Friends and allies
// are likelier to say yes, and an ally most of all when the asker's on the block and it's the veto (whoever wins it
// can come off the block, and the ally's safe either way). Nobody on the block throws the veto, and bots in danger
// don't throw the HoH. `role`: the comp it's for.
export function askToThrow(
    gs: MutableGameState,
    ledger: Ledger,
    actorId: number,
    botId: number,
    role: "hoh" | "veto",
    nomineeIds: number[],
    week: number,
    ally: boolean,
    inDanger: boolean
): SocialOutcome {
    const bot = getById(gs, botId);
    const actor = getById(gs, actorId);
    const comp = role === "veto" ? "the veto" : "the HoH comp";
    if (role === "veto" && nomineeIds.includes(botId)) return { text: `${bot.name} is on the block: they're not throwing ${comp}.`, good: false };
    let base = 0.1 + 0.6 * (bot.relationships[actorId] ?? 0) + (ally ? 0.25 : 0);
    if (role === "veto" && ally && nomineeIds.includes(actorId)) base += 0.25; // the veto lets them save themselves
    if (inDanger) base -= 0.3;
    const p = clamp(base * socialFactor(actor) * belief(ledger, botId, actorId), 0.03, 0.85);
    if (rand() >= p) {
        shiftRelationship(gs, actorId, botId, -0.02);
        return { text: `${bot.name} wants to win ${comp} themselves.`, good: false };
    }
    // the favour: safety next week, if the asker wins HoH
    pledge(ledger, "safety", actorId, botId, week + 1);
    shiftRelationship(gs, actorId, botId, 0.02);
    return { text: `${bot.name} will throw ${comp} for you. You owe them one: they're safe if you win HoH next week.`, good: true };
}

// Bots approach players with deals: final-two offers from close friends, and nominees asking for votes.
export function botDealApproaches(
    gs: MutableGameState,
    ledger: Ledger,
    humanId: number,
    humanIds: number[],
    nomineeIds: number[],
    campaign: boolean,
    hohId?: number,
    // a comp coming up a bot could ask the player to throw: the HoH comp (anyone), or the veto (nominees ask)
    throwRole?: "hoh" | "veto" | null,
    // who can play that comp (last week's HoH can't play the HoH comp): nobody asks, or is asked, to throw one they can't
    canPlay: (id: number) => boolean = () => true
): DealApproach[] {
    const out: DealApproach[] = [];
    let asks = 0;
    let throwAsks = 0;
    const house = nonEvictedHouseguests(gs);
    const voter = humanId !== hohId && !nomineeIds.includes(humanId);
    house
        .filter((hg) => !humanIds.includes(hg.id) && hg.id !== humanId)
        .forEach((bot) => {
            const rel = bot.relationships[humanId];
            if (campaign && voter && nomineeIds.includes(bot.id) && rand() < clamp(0.3 + 0.04 * getSocial(bot) + 0.3 * rel, 0.1, 0.9)) {
                out.push({ kind: "votePlea", fromId: bot.id });
                return;
            }
            // someone not on the block, rounding up votes against the nominee it wants gone
            if (campaign && voter && !nomineeIds.includes(bot.id) && nomineeIds.length >= 2 && asks < 2 && rel > 0.05) {
                const target = [...nomineeIds].sort((a, b) => bot.relationships[a] - bot.relationships[b])[0];
                if (rand() < clamp(0.1 + 0.02 * getSocial(bot) + 0.25 * rel, 0.05, 0.5)) {
                    asks++;
                    out.push({ kind: "voteAsk", fromId: bot.id, targetId: target });
                    return;
                }
            }
            // "throw it for me": a friend who needs the win (the veto: a nominee; the HoH: someone in danger)
            if (throwRole && throwAsks < 1 && rel > 0.3 && canPlay(humanId) && canPlay(bot.id)) {
                const needs =
                    throwRole === "veto"
                        ? nomineeIds.includes(bot.id) && !nomineeIds.includes(humanId)
                        : house.some((hg) => hg.id !== bot.id && hg.hitList.slice(0, 2).some((e) => e.id === bot.id));
                if (needs && rand() < clamp(0.08 + 0.3 * rel, 0.05, 0.35)) {
                    throwAsks++;
                    out.push({ kind: "throwAsk", fromId: bot.id, role: throwRole });
                    return;
                }
            }
            if (house.length >= 4 && house.length <= 10 && rel > 0.45 && !hasFinal2(ledger, bot.id, humanId)) {
                if (final2Partners(ledger, bot.id).length === 0 && rand() < 0.15) out.push({ kind: "final2", fromId: bot.id });
            }
        });
    return out;
}
