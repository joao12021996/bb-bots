import React from "react";
import { MAP_MIN, MAP_MIN_ALL, MapEdge, RelationshipMap } from "./ui/relationshipMapData";
import { memoryText, standout } from "./social/memories";
import { exclude, GameState, getById, Houseguest, MutableGameState, nonEvictedHouseguests, sameGenderPull } from "../model";
import { rng } from "../utils";
import { generateHohCompScene } from "../components/episode/scenes/hohCompScene";
import { Scene } from "../components/episode/scenes/scene";
import { NextEpisodeButton } from "../components/nextEpisodeButton/nextEpisodeButton";
import { CompDefinition } from "./comps/compTypes";
import { KNOCKOUT_ID } from "./comps/knockout";
import { TAINTED_WINE_ID } from "./comps/taintedWine";
import { compById, pickQuickComp } from "./comps";
import { botSocialTime, shiftRelationship, socialFactor } from "./social/socialActions";
import { aliveMembers, Alliance, botAllianceTime, botSplinters, botSuggestion, cleanName, currentTargets, discussTarget, doubleAgents, getAlliance, holdMeeting, leakAlliance, leaveAlliance, meetingSplit, mergeTwins, MoveOutcome, proposeMerge } from "./social/alliances";
import { SpeechTone } from "./ui/speechPrompt";
import { MEMORY_DUEL_ID } from "./comps/memoryDuel";
import { PowerSlot } from "./social/powers";
import { houseFeed, madeUp, Rivalry } from "./social/feed";
import { exitReport } from "./social/exit";
import { endgameOpen, Pact, pactBroken, pactOf } from "./social/endgame";
import { listNames } from "../utils/listStrings";
import { HOH, VETO } from "./terms";
import { isRevealed, reveal, trustOf, honorChance, compareNotes, shiftTrust } from "./social/promises";
import { blameVote } from "./social/campaign";
import { apparentRelationship, assignPersonalities, hash01, PersonalityId, PersonalityInfo, PERSONALITIES, Situation, voice } from "./social/personality";
import { botShowmances, partnerOf, Showmance } from "./social/showmance";
import { botFight, botRumours, compWins, checkRumours, exposeAllianceHoppers, passRumours, sidesText, threatLevel, walkedInOn } from "./social/drama";
import { addGrudge, emptyJury, grudgeOf, JuryBook, jurorType, JurorType, newcomerTalks } from "./social/jury";
import { PawnTalk as PawnTalkRecord } from "./social/pawnTalk";
import { feelingLabel } from "./social/socialActions";
import { DiaryEntry, diaryEntries, recapText } from "./social/diary";
import { battleBackCandidates, battleBackDue, haveNotCount } from "./social/twists";
import { afterSocial, blockName as socialBlockName, nomsSetStep, Step } from "./week";

import { ControllerSocial } from "./controllerSocial";
import { AllianceChat as AllianceChatState, ALLIANCE_CHAT_MAX, ChatLine, chatLine, CHAT_KEEP, nameList, readGroupMessage } from "./social/allianceChat";
import { mentionsIn } from "./social/botTalk";
import { botConversations, HouseTalk, HOUSE_TALK_KEEP } from "./social/houseTalk";
import { compatibility, eventInterests, INTEREST_EVENTS, interestName, Interests, interestsFor } from "./social/interests";
import { shuffled } from "./comps/random";

// Life in the house around the ceremonies: the jury, personalities and showmances, the endgame, feuds, alliances,
// what happens when social time ends, the HoH comp, Have-Nots, the Battle Back and the diary room.
export abstract class ControllerHouse extends ControllerSocial {
    // ---------- defined in a later part of the controller ----------
    protected abstract pawnMemories(hohId: number): void;
    public abstract targetExclude(): number[];

    // ---------- the jury ----------

    get juryBook(): JuryBook {
        if (!this.state.jury) this.state.jury = emptyJury();
        return this.state.jury;
    }

    public jurorTypeOf(id: number): JurorType {
        return jurorType(this.personalities[id], `${this.state.seed}:${id}`);
    }

    protected jurorIds(): number[] {
        return this.gameState.houseguests.filter((hg) => hg.isJury && hg.isEvicted).map((hg) => hg.id);
    }

    // What each juror holds against (or for) `id`, as far as `id` can tell: they know what they did.
    public juryView(id: number): { juror: Houseguest; amount: number; reasons: string[] }[] {
        return this.jurorIds()
            .filter((j) => j !== id)
            .map((j) => {
                const g = grudgeOf(this.juryBook, j, id);
                return { juror: this.player(j), amount: g.amount, reasons: g.reasons };
            });
    }

    // A new juror remembers how they got there: who nominated them (or cut them), who voted them out,
    // who lied to them, and who kept or broke their word. In the jury house, the truth comes out.
    protected recordEvictionGrudges(
        evictedIds: number[],
        hohId: number | undefined,
        votes: { [voterId: number]: number },
        pawns: PawnTalkRecord[],
        how: string
    ) {
        const s = this.state;
        const gs = s.gameState;
        const jury = this.juryBook;
        this.reseed("jury");
        // every player still in the house can send a goodbye message (or say nothing): to a juror, it matters
        const counted = !(hohId !== undefined && votes[hohId] === undefined && Object.keys(votes).length === 0);
        evictedIds.forEach((e) =>
            this.alivePlayers
                .filter((p) => p.id !== e && this.isHuman(p))
                .forEach(
                    (p) =>
                        (s.week.goodbyes = [
                            ...(s.week.goodbyes || []),
                            { playerId: p.id, evictedId: e, helped: counted && (p.id === hohId || votes[p.id] === e) },
                        ])
                )
        );
        evictedIds.forEach((e) => {
            if (!getById(gs, e).isJury) return;
            if (hohId !== undefined) addGrudge(jury, e, hohId, -0.25, how);
            Object.keys(votes)
                .map(Number)
                .filter((v) => votes[v] === e && Math.abs(rng().randomFloat()) < 0.5)
                .forEach((v) => addGrudge(jury, e, v, -0.12, "voted me out"));
            pawns.filter((t) => t.toId === e).forEach((t) => addGrudge(jury, e, t.hohId, -0.35, "told me I wasn't the target"));
            this.ledger.pledges
                .filter((p) => p.toId === e)
                .forEach((p) => {
                    if (p.status === "broken") addGrudge(jury, e, p.fromId, -0.35, "broke a promise to me");
                    if (p.status === "kept") addGrudge(jury, e, p.fromId, 0.15, "kept their word to me");
                });
            this.ledger.claims
                .filter(
                    (c) =>
                        c.toId === e &&
                        (c.caught || (c.kind === "vote" && votes[c.fromId] === e && c.aboutId !== e) || (c.kind === "rumour" && !c.true))
                )
                .forEach((c) => addGrudge(jury, e, c.fromId, -0.25, "lied to my face"));
            const lines = newcomerTalks(gs, jury, e, this.jurorIds());
            s.week.juryHouse = [...(s.week.juryHouse || []), ...lines];
        });
    }

    // The jury house goes in the episode recap (single player only: in pass-and-play it's a secret).
    protected pushJuryHouse() {
        const s = this.state;
        const lines = s.week.juryHouse || [];
        if (lines.length === 0 || this.multiplayer) return;
        this.weekScenes.push(
            new Scene({
                title: "Jury House",
                gameState: s.gameState,
                content: (
                    <div style={{ textAlign: "center" }}>
                        <h3 style={{ fontWeight: 700, fontSize: "1.3rem" }}>🧑‍⚖️ Meanwhile, in the jury house</h3>
                        {lines.map((line, i) => (
                            <p key={i}>{line}</p>
                        ))}
                        <NextEpisodeButton />
                    </div>
                ),
            })
        );
        s.week.juryHouse = [];
    }

    // After an eviction, every player still in the house can send the evicted houseguest a goodbye message, or say
    // nothing. To a juror it matters: whoever helped send them there gets judged on it (objective jurors respect a
    // game move, bitter ones want an apology), and a kind word from anyone else is remembered at the finale.
    protected goodbyes() {
        const s = this.state;
        const list = (s.week.goodbyes || []).filter((g) => !this.player(g.playerId).isEvicted && this.isHuman({ id: g.playerId }));
        if (list.length === 0) return this.goTo(this.battleBackDue() ? Step.BattleBack : Step.WeekStart);
        const { playerId, evictedId, helped } = list[0];
        const done = () => {
            s.week.goodbyes = list.slice(1);
            this.save();
            this.run();
        };
        const player = this.player(playerId);
        const juror = this.player(evictedId);
        // `helped` left out: an old save, where only those who sent them home got to say goodbye
        const sentHome = helped !== false;
        const tones: SpeechTone[] = sentHome
            ? [
                  { id: "game", label: "🎯 It was a game move", blurb: "Explain it was strategy, not personal. Respected by jurors who judge the game." },
                  { id: "sorry", label: "🙏 Apologize", blurb: "Say you're sorry it had to be them. Goes a long way with jurors who vote with their hearts." },
                  { id: "gloat", label: "😈 Gloat", blurb: "Tell them exactly why they had to go. Nobody likes this. Some respect it." },
                  { id: "silent", label: "🤐 Say nothing", blurb: "No message at all. Some jurors won't even notice. Some will." },
              ]
            : [
                  { id: "kind", label: "🫂 Wish them well", blurb: "A warm goodbye. Jurors who vote with their hearts remember who was kind." },
                  { id: "respect", label: "🎯 Respect their game", blurb: "Tell them they played hard. Lands with jurors who judge the game." },
                  { id: "silent", label: "🤐 Say nothing", blurb: "No message. You didn't send them home, so most won't mind." },
              ];
        const juryText = juror.isJury
            ? "They're heading to the jury house, and they'll have a vote at the finale."
            : "They won't be on the jury, but houseguests have been known to come back.";
        this.privately(playerId, `${player.name}, a message for ${juror.name}`, () =>
            this.show({
                kind: "speech",
                actorId: playerId,
                title: `Goodbye message to ${juror.name}`,
                text: `${juror.name} has been evicted. ${juryText}${sentHome ? " You helped send them there." : ""} Anything to say?`,
                tones,
                deliver: (toneId) => {
                    const type = this.jurorTypeOf(evictedId);
                    const effect: { [tone: string]: [number, string] } = {
                        game: [type === "objective" ? 0.25 : 0.05, "explained it was just a game move"],
                        sorry: [type === "bitter" ? 0.25 : 0.05, "apologized on my way out"],
                        gloat: [type === "objective" ? -0.1 : -0.35, "gloated when I left"],
                        silent: sentHome ? [type === "bitter" ? -0.08 : 0, "didn't even say goodbye"] : [0, ""],
                        kind: [type === "bitter" ? 0.15 : 0.05, "wished me well on my way out"],
                        respect: [type === "objective" ? 0.12 : 0.04, "respected the game I played"],
                    };
                    const [amount, reason] = effect[toneId];
                    if (amount !== 0) addGrudge(this.juryBook, evictedId, playerId, amount, reason);
                    // a player who was evicted gets the message
                    const tone = tones.find((t) => t.id === toneId);
                    if (toneId !== "silent" && tone && this.isHuman({ id: evictedId }))
                        this.tell([evictedId], `💌 A goodbye message from ${player.name}: ${tone.label}.`);
                    this.save();
                    return [
                        toneId === "silent" ? "(no message)" : `Your message is on its way to ${juror.name}.`,
                        amount > 0.1
                            ? `🙂 Word from the jury house: ${juror.name} appreciated it.`
                            : amount < -0.05
                            ? `😠 Word from the jury house: that landed badly with ${juror.name}.`
                            : `😐 Hard to say how ${juror.name} took it.`,
                    ];
                },
                next: done,
            })
        );
    }

    // ---------- personalities, hidden feelings, trust and showmances ----------

    get personalities(): { [id: number]: PersonalityId } {
        const s = this.state;
        if (!s.personalities) {
            const bots = s.gameState.houseguests.filter((hg) => !this.isHuman(hg));
            s.personalities = assignPersonalities(bots, s.seed);
        }
        return s.personalities;
    }

    // What everyone loves and can't stand (see interests.ts). Older saves get theirs dealt when they load (and no
    // first impressions: the season's already going).
    get interests(): { [id: number]: Interests } {
        const s = this.state;
        if (!s.interests) s.interests = dealAllInterests(s.gameState, s.seed);
        return s.interests;
    }

    public interestsOf(id: number): Interests {
        return this.interests[id] || { likes: [], dislikes: [] };
    }

    public traitsOf(id: number): PersonalityInfo | undefined {
        const p = this.personalities[id];
        return p ? PERSONALITIES[p] : undefined;
    }

    // ---------- the endgame: final-three pacts, and making your case (see endgame.ts) ----------

    get pacts(): Pact[] {
        if (!this.state.pacts) this.state.pacts = [];
        return this.state.pacts;
    }

    // Whether the endgame's extra social actions are open (the last few houseguests).
    public endgameOpen(): boolean {
        return endgameOpen(this.gameState);
    }

    // The two others in a houseguest's final-three pact, while all three are still in the house.
    public pactPartners(id: number): number[] {
        const pact = pactOf(this.pacts, id, this.gameState);
        return pact ? pact.ids.filter((x) => x !== id) : [];
    }

    public madeCaseTo(playerId: number, botId: number): boolean {
        return ((this.state.juryCases || {})[playerId] || []).includes(botId);
    }

    // Someone in a pact put another member on the block: the pact's over, and everyone in it knows who ended it.
    protected checkPacts(byId: number, nomineeIds: number[]) {
        nomineeIds.forEach((nominee) => {
            const pact = this.mutate((gs) => pactBroken(gs, this.pacts, byId, nominee));
            if (!pact) return;
            this.state.pacts = this.pacts.filter((p) => p !== pact);
            const by = this.player(byId).name;
            this.tell(
                pact.ids.filter((id) => id !== byId),
                `💔 So much for the final three: ${by} put ${this.player(nominee).name} on the block.`
            );
            this.logMove("backstab", byId, nominee, `${by} broke a final-three pact and nominated ${this.player(nominee).name}`, 2.5);
        });
    }

    get rivalries(): Rivalry[] {
        if (!this.state.rivalries) this.state.rivalries = [];
        return this.state.rivalries;
    }

    // The houseguest(s) someone is feuding with.
    public rivalsOf(id: number): number[] {
        return this.rivalries.filter((r) => (r.a === id || r.b === id) && !this.player(r.a).isEvicted && !this.player(r.b).isEvicted).map((r) => (r.a === id ? r.b : r.a));
    }

    // A blow-up starts a feud (if they weren't in one already). The house knows: it's in the feed, and in every
    // player's notes on the two of them.
    protected startRivalry(aId: number, bId: number) {
        if (this.rivalries.some((r) => (r.a === aId && r.b === bId) || (r.a === bId && r.b === aId))) return;
        const week = this.gameState.phase;
        this.rivalries.push({ a: aId, b: bId, week });
        const a = this.player(aId).name;
        const b = this.player(bId).name;
        this.feedPush(`💥 ${a} and ${b} had it out in front of everyone. Those two are done with each other.`);
        this.state.humanIds.forEach((h) => {
            if (h !== aId) this.noteIntel(h, aId, `💥 Feuding with ${b} since week ${week}.`);
            if (h !== bId) this.noteIntel(h, bId, `💥 Feuding with ${a} since week ${week}.`);
        });
    }

    // Feuds end when the two make up, or one of them leaves.
    protected settleRivalries() {
        const gs = this.gameState;
        this.state.rivalries = this.rivalries.filter((r) => {
            const a = this.player(r.a);
            const b = this.player(r.b);
            if (a.isEvicted || b.isEvicted) return false;
            if (r.week === gs.phase || !madeUp(gs, r)) return true;
            this.feedPush(`🤝 ${a.name} and ${b.name} have buried the hatchet.`);
            this.state.humanIds.forEach((h) => {
                if (h !== r.a) this.noteIntel(h, r.a, `🤝 Made up with ${b.name} (week ${gs.phase}).`);
                if (h !== r.b) this.noteIntel(h, r.b, `🤝 Made up with ${a.name} (week ${gs.phase}).`);
            });
            return false;
        });
    }

    // A bot HoH with a feud going puts its rival up, more often than not.
    protected rivalTarget(hohId: number): number[] {
        const rivals = this.rivalsOf(hohId);
        if (rivals.length === 0 || Math.abs(rng().randomFloat()) >= 0.7) return [];
        const hoh = this.player(hohId);
        return [[...rivals].sort((x, y) => hoh.relationships[x] - hoh.relationships[y])[0]];
    }

    get showmances(): Showmance[] {
        if (!this.state.showmances) this.state.showmances = [];
        return this.state.showmances;
    }

    public showmancePartner(id: number): number | undefined {
        return partnerOf(this.showmances, id);
    }

    // A line in a bot's own voice. `key` keeps the choice of line stable for a given moment.
    // Who a houseguest likes least in the house, besides the one they're talking to (for lines that name them).
    protected leastLiked(id: number, exceptId: number): string {
        const hg = this.player(id);
        const others = nonEvictedHouseguests(this.gameState).filter((o) => o.id !== id && o.id !== exceptId);
        if (others.length === 0) return "";
        return others.reduce((a, b) => ((hg.relationships[b.id] ?? 0) < (hg.relationships[a.id] ?? 0) ? b : a)).name;
    }

    public say(botId: number, situation: Situation, key: string, name: string = ""): string {
        return voice(this.personalities[botId], situation, `${this.state.seed}:${this.gameState.phase}:${botId}:${key}`, name);
    }

    // How `otherId` seems to feel about `viewerId`: bots can fake it (depending on their personality),
    // unless their mask slipped recently. Players see each other as they are.
    public feelingOf(viewerId: number, otherId: number): number {
        const viewer = this.player(viewerId);
        const real = viewer.relationships[otherId] ?? 0;
        if (this.isHuman({ id: otherId }) || !this.isHuman({ id: viewerId })) return real;
        const week = this.gameState.phase;
        return apparentRelationship(
            real,
            this.personalities[otherId],
            `${this.state.seed}:${week}:${otherId}:${viewerId}`,
            isRevealed(this.ledger, otherId, viewerId, week)
        );
    }

    // What a gossip lets slip to a player: an alliance among the others, or who somebody's after. It's true, and
    // it goes in the player's notes on the people it's about.
    protected gossipFrom(botId: number, playerId: number, roll: number): string | null {
        const gs = this.gameState;
        const bot = this.player(botId);
        const name = (id: number) => this.player(id).name;
        const alive = (id: number) => !this.player(id).isEvicted;
        const groups = this.book.alliances
            .map((a) => ({ a, members: a.memberIds.filter(alive) }))
            .filter((x) => x.members.length >= 2 && !x.members.includes(playerId));
        const after = nonEvictedHouseguests(gs)
            .filter((hg) => hg.id !== botId && hg.id !== playerId && !this.isHuman(hg))
            .map((hg) => ({ hg, targets: currentTargets(this.book, gs, hg.id).filter((t: number) => alive(t) && t !== hg.id) }))
            .filter((x) => x.targets.length > 0);
        const options: (() => string)[] = [];
        groups.forEach(({ a, members }) =>
            options.push(() => {
                members.forEach((m) => this.noteIntel(playerId, m, `🗣️ ${bot.name} let slip they're in ${a.name} with ${members.filter((x) => x !== m).map(name).join(", ")} (week ${gs.phase}).`));
                return `🗣️ ${bot.name} couldn't keep it in: "Don't tell anyone, but ${members.map(name).join(", ")} are working together. They call it ${a.name}."`;
            })
        );
        after.forEach(({ hg, targets }) =>
            options.push(() => {
                this.noteIntel(playerId, hg.id, `🗣️ ${bot.name} says they're after ${name(targets[0])} (week ${gs.phase}).`);
                const you = targets[0] === playerId;
                return `🗣️ ${bot.name} couldn't keep it in: "You didn't hear it from me, but ${hg.name} wants ${you ? "you" : name(targets[0])} out."`;
            })
        );
        if (options.length === 0) return null;
        return options[Math.min(options.length - 1, Math.floor(roll * options.length))]();
    }

    // How much `listener` believes `speaker` (separate from how much they like them).
    public trustIn(listener: number, speaker: number): number {
        return trustOf(this.ledger, listener, speaker);
    }

    // How likely a bot is to keep its word: how it feels, and who it is.
    protected honor(botId: number, toId: number): number {
        const info = this.traitsOf(botId);
        let h = honorChance(this.gameState, botId, toId) + (info ? info.honor : 0);
        // casual bots keep their word more; cutthroat bots break it when it suits them
        h += { easy: 0.1, normal: 0, hard: 0, cutthroat: -0.15 }[this.difficulty] ?? 0;
        if (this.personalities[botId] === "wildcard") h += (Math.abs(rng().randomFloat()) - 0.5) * 0.5;
        return Math.max(0.05, Math.min(0.99, h));
    }

    protected compBoost(id: number, comp: CompDefinition, seed: number): number {
        const p = this.personalities[id];
        if (!p) return 0;
        let boost = PERSONALITIES[p].compBoost;
        if (p === "superfan" && (comp.kind === "quiz" || comp.kind === "memory")) boost += 0.1;
        if (p === "wildcard") boost += (hash01(`${seed}:${id}:wild`) - 0.5) * 0.3;
        return boost;
    }

    // Who a bot HoH goes after, given its personality.
    protected personalityTargets(hohId: number): number[] {
        const p = this.personalities[hohId];
        const hoh = this.player(hohId);
        const love = partnerOf(this.showmances, hohId);
        const allies = this.allyIds(hohId);
        const pool = nonEvictedHouseguests(this.gameState).filter((hg) => hg.id !== hohId && hg.id !== love && !allies.includes(hg.id));
        if (pool.length === 0) return [];
        const top = (score: (hg: Houseguest) => number) => [...pool].sort((a, b) => score(b) - score(a))[0];
        if (p === "compBeast") {
            const threat = top((hg) => hg.hohWins + hg.povWins);
            return threat.hohWins + threat.povWins > 0 ? [threat.id] : [];
        }
        if (p === "villain") return [top((hg) => -hoh.relationships[hg.id]).id];
        if (p === "mastermind") return [top((hg) => hg.popularity).id];
        if (p === "superfan") return [top((hg) => hg.powerRanking).id]; // a big move
        if (p === "hunter") {
            // whoever's coasting: no comp wins, never on the block (the longer the season, the surer it is)
            const coasting = pool.filter((hg) => hg.hohWins + hg.povWins === 0 && hg.nominations === 0);
            if (coasting.length === 0 || this.state.history.length < 2) return [];
            return [[...coasting].sort((a, b) => hoh.relationships[a.id] - hoh.relationships[b.id])[0].id];
        }
        // the one the house has already turned on: nobody on the jury will hold it against them
        if (p === "diplomat") return [top((hg) => -hg.popularity).id];
        return [];
    }

    // A bot HoH may go after a showmance as a pair.
    protected showmanceTarget(hohId: number): number[] {
        const alive = (id: number) => !this.player(id).isEvicted;
        const couple = this.showmances.find((sm) => sm.a !== hohId && sm.b !== hohId && alive(sm.a) && alive(sm.b));
        if (!couple || Math.abs(rng().randomFloat()) >= 0.5) return [];
        return [couple.a, couple.b];
    }

    protected endShowmances(evictedIds: number[]) {
        const s = this.state;
        s.showmances = this.showmances.filter((sm) => {
            const gone = [sm.a, sm.b].find((id) => evictedIds.includes(id));
            if (gone === undefined) return true;
            const partner = gone === sm.a ? sm.b : sm.a;
            this.tell([partner], `💔 ${this.player(gone).name} is gone. You're on your own in this house now.`);
            if (!evictedIds.includes(partner)) this.feedPush(`💔 ${this.player(partner).name} hasn't said a word since ${this.player(gone).name} walked out the door.`);
            if (this.player(gone).isJury) addGrudge(this.juryBook, gone, partner, 0.4, "was my showmance");
            return false;
        });
    }

    // Wildcards' moods swing: a random relationship of theirs lurches one way or the other.
    protected wildcardSwings(gs: MutableGameState) {
        const house = nonEvictedHouseguests(gs);
        house
            .filter((hg) => this.personalities[hg.id] === "wildcard")
            .forEach((hg) => {
                const others = house.filter((o) => o.id !== hg.id);
                if (others.length === 0) return;
                const other = others[Math.floor(Math.abs(rng().randomFloat()) * others.length)];
                shiftRelationship(gs, hg.id, other.id, (Math.abs(rng().randomFloat()) - 0.5) * 0.24);
            });
    }

    // The end-of-season reveal: who everyone really was, and (single player) how they really felt about you.
    protected whoTheyWere(): JSX.Element {
        const gs = this.state.gameState;
        const me = this.multiplayer ? null : this.players[0];
        const bots = gs.houseguests.filter((hg) => !this.isHuman(hg) && this.personalities[hg.id]);
        return (
            <div>
                <h3 style={{ fontWeight: 800, fontSize: "1.2rem", margin: "16px 0 6px" }}>🎭 Who they really were</h3>
                <div className="bbb-skills-reveal">
                    {bots.map((hg) => {
                        const info = PERSONALITIES[this.personalities[hg.id]];
                        const real = me ? feelingLabel(hg.relationships[me.id] ?? 0) : null;
                        return (
                            <div key={hg.id}>
                                <img src={hg.imageURL} alt="" />
                                <b>{hg.name}</b>
                                <span>
                                    {info.emoji} {info.label}
                                </span>
                                {real && (
                                    <span>
                                        really: {real.emoji} {real.label}
                                    </span>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    }

    // After the eviction: players who voted against the nominee who stayed can pin it on someone else.
    // "Why you went home": an evicted player, on their way out, gets the whole chain (see exit.ts). For their eyes
    // only: the votes stay secret in the house.
    protected exitInterview(evictedId: number) {
        const s = this.state;
        const week = s.history[s.history.length - 1];
        const gs = s.gameState;
        const me = this.player(evictedId);
        const houseSize = nonEvictedHouseguests(gs).length + week.evictedIds.length;
        // how big a threat they looked going into the week (they're out of the house now)
        const threatRank = threatLevel(s.weekStartState, s.history.slice(0, -1), evictedId).rank;
        const report = exitReport({
            gs,
            week,
            evictedId,
            humanIds: s.humanIds,
            nominatorId: this.blameFor(evictedId),
            replacement: !!s.week.initialNoms && !s.week.initialNoms.includes(evictedId),
            said: (s.week.intel || {})[evictedId] || {},
            allies: this.allyIds(evictedId).filter((id) => !this.player(id).isEvicted),
            compWins: compWins(me, s.history),
            timesNominated: me.nominations,
            brokenPromises: this.ledger.pledges.filter((p) => p.fromId === evictedId && p.status === "broken").length,
            threatRank,
            houseSize,
        });
        s.week.exitShown = [...(s.week.exitShown || []), evictedId];
        this.save();
        const scene = new Scene({
            title: "Why you went home",
            gameState: gs,
            content: (
                <div className="bbb-exit">
                    <h3>🚪 {me.name}, here's why you went home</h3>
                    <p className="bbb-exit-headline">{report.headline}</p>
                    <div className="bbb-exit-part">
                        <b>🎯 How you got on the block</b>
                        {report.block.map((line, i) => (
                            <p key={i}>{line}</p>
                        ))}
                    </div>
                    {(report.against.length > 0 || report.secretVotes > 0) && (
                        <div className="bbb-exit-part">
                            <b>🗳️ Who voted you out</b>
                            {report.against.map((v) => (
                                <p key={v.name}>
                                    <b>{v.name}</b>
                                    {v.lied && <span className="bbb-exit-lied"> lied to your face</span>}: {v.why}.
                                </p>
                            ))}
                            {report.secretVotes > 0 && (
                                <p className="bbb-subtle">
                                    {report.secretVotes === 1 ? "One more vote came" : `${report.secretVotes} more votes came`} from other players. Their votes stay secret.
                                </p>
                            )}
                        </div>
                    )}
                    {report.kept.length > 0 && (
                        <div className="bbb-exit-part">
                            <b>🤝 Who tried to keep you</b>
                            <p>{report.kept.join(", ")}.</p>
                        </div>
                    )}
                    <div className="bbb-exit-part">
                        <b>💡 For next time</b>
                        {report.lessons.map((line, i) => (
                            <p key={i}>{line}</p>
                        ))}
                    </div>
                    <NextEpisodeButton />
                </div>
            ),
        });
        this.privately(evictedId, `${me.name}, before you go`, () => this.show({ kind: "scene", scene }));
    }

    protected fallout() {
        const s = this.state;
        const last = s.history[s.history.length - 1];
        const leaving = last
            ? last.evictedIds.find((id) => this.isHuman({ id }) && this.player(id).isEvicted && !(s.week.exitShown || []).includes(id) && !this.isRuleBreaker(id) && !this.isAutopilot(id))
            : undefined;
        if (leaving !== undefined) return this.exitInterview(leaving);
        const list = s.week.hinky || [];
        const next = list.find((h) => !this.player(h.voterId).isEvicted && !this.player(h.targetId).isEvicted && this.isHuman({ id: h.voterId }));
        if (!next) return this.goodbyes();
        const voter = this.player(next.voterId);
        const target = this.player(next.targetId);
        const nomIds = s.week.nomineeIds || [];
        const options = nonEvictedHouseguests(s.gameState).filter(
            (hg) => hg.id !== voter.id && hg.id !== target.id && hg.id !== s.week.hohId && !nomIds.includes(hg.id)
        );
        this.privately(voter.id, `${voter.name}, about that vote`, () =>
            this.show({
                kind: "choose",
                actorId: voter.id,
                title: "Rogue Vote",
                text: `You voted to evict ${target.name}, and ${target.name} is still here, wondering who it was. Pin your vote on someone else, or keep quiet and hope nobody figures it out?`,
                options,
                count: 1,
                noneLabel: "Keep quiet",
                confirmLabel: "Pin it on them",
                resolve: (ids) => {
                    this.reseed(`blame:${voter.id}`);
                    const result = this.mutate((gs) => blameVote(gs, this.ledger, voter.id, target.id, ids.length > 0 ? ids[0] : null));
                    this.tellAll(result.news);
                    s.week.hinky = list.filter((h) => h !== next);
                    this.save();
                    this.show({
                        kind: "scene",
                        scene: new Scene({
                            title: "Rogue Vote",
                            gameState: s.gameState,
                            content: (
                                <div style={{ textAlign: "center" }}>
                                    <h3 style={{ fontWeight: 700, fontSize: "1.3rem" }}>🗳️ Rogue Vote</h3>
                                    <p>
                                        {result.good ? "👍" : "👎"} {result.text}
                                    </p>
                                    <NextEpisodeButton />
                                </div>
                            ),
                        }),
                    });
                },
            })
        );
    }

    // Called by the social screen when the current player is done: on to alliance time.
    public endSocial = () => {
        const s = this.state;
        const actor = this.socialActor;
        if (actor) {
            s.news[actor.id] = [];
            s.approaches[actor.id] = this.approachesFor(actor.id).filter((a) => a.kind === "invite");
        }
        const by = actor && this.socialTogether && s.socialBy ? s.socialBy[actor.id] : undefined;
        if (by) {
            if (by.stage !== "social") return;
            by.stage = "alliance";
        } else s.socialStage = "alliance";
        this.save();
        this.run();
    };

    // Alliance time: the current player suggests a target. The alliance meets once every player in it has
    // weighed in this block (bots always have an opinion).
    public allianceSuggest(allianceId: number, targetId: number | null, backupId: number | null = null): string[] {
        const s = this.state;
        const actor = this.socialActor;
        const a = getAlliance(s.book, allianceId);
        if (!a || a.met || this.allianceStandsDown(a)) return [];
        a.suggestions[actor.id] = targetId;
        a.backupSuggestions = { ...(a.backupSuggestions || {}), [actor.id]: this.planBWeek && backupId !== targetId ? backupId : null };
        a.memberIds.forEach((m) => this.noteRead(actor.id, m)); // alliance time: you get a read on your allies
        const later = this.allianceWaitingOn(a, actor.id).map((id) => this.player(id));
        if (later.length > 0) {
            this.save();
            return [`Your pick is in. ${later.map((p) => p.name).join(" and ")} will weigh in before ${a.name} decides.`];
        }
        this.reseed(`meeting:${a.id}`);
        const result = this.mutate((gs) => holdMeeting(gs, a, s.humanIds, this.targetBlock(), this.targetExclude(), this.planBWeek));
        this.tellAlliance(a, `🤝 ${a.name} met. ${result.lines[result.lines.length - 1]}`, actor.id);
        result.lines.forEach((line) => s.socialLog.push(`🤝 ${line}`));
        if (a.chemistry <= 0) this.dissolve(a);
        this.save();
        return result.lines;
    }

    // The players an alliance's meeting still waits on (besides `selfId`): online, those in it still at social or
    // alliance time who haven't had their say; taking turns, those whose turn is still to come.
    public allianceWaitingOn(a: Alliance, selfId: number): number[] {
        const s = this.state;
        const by = this.socialTogether ? s.socialBy : undefined;
        if (by) return a.memberIds.filter((id) => id !== selfId && by[id] && by[id].stage !== "done" && a.suggestions[id] === undefined);
        return this.turnOrder
            .slice(s.socialTurn + 1)
            .filter((p) => a.memberIds.includes(p.id))
            .map((p) => p.id);
    }

    // A split alliance meeting: the player argues for a target, or goes along with the alliance's pick.
    public allianceDiscuss(allianceId: number, move: { kind: "argue"; targetId: number } | { kind: "concede" }): string[] {
        const s = this.state;
        const actor = this.socialActor;
        const a = getAlliance(s.book, allianceId);
        if (!a || !actor || !a.memberIds.includes(actor.id) || !meetingSplit(s.gameState, a)) return [];
        this.reseed(`discuss:${a.id}`);
        const result = this.mutate((gs) => discussTarget(gs, a, actor.id, s.humanIds, move));
        this.tellAlliance(a, `💬 ${a.name} talked it out. ${result.lines[result.lines.length - 1]}`, actor.id);
        result.lines.forEach((line) => s.socialLog.push(`💬 ${line}`));
        this.save();
        return result.lines;
    }

    // ---------- bots talking to each other ----------

    // A few real conversations between bots (see houseTalk.ts). Each player overhears some of them: a scheme they
    // hear about goes in their notes.
    protected houseConversations(gs: MutableGameState) {
        const s = this.state;
        const round = (s.talkRound = (s.talkRound || 0) + 1);
        const rand = () => Math.abs(rng().randomFloat());
        const noms = s.week.nomineeIds || [];
        const talks = botConversations(gs, s.humanIds, round, this.currentDay(), rand, {
            nomineeIds: nomsSetStep(s.step) ? noms : [],
            hohId: s.week.hohId,
            sharedAlliance: (x, y) => this.book.alliances.find((al) => al.memberIds.includes(x) && al.memberIds.includes(y)),
            partner: (id) => partnerOf(this.showmances, id),
            chatty: (id) => (this.traitsOf(id)?.chats ?? 1) * (this.isHaveNot(id) ? 0.4 : 1),
            interests: (id) => this.interestsOf(id),
            memory: (fromId, aboutId, good) => {
                const m = standout(this.memories(fromId, aboutId), good);
                return m && memoryText(m, this.player(aboutId).name);
            },
        });
        // rumours go around, too (see passRumours)
        const passed = passRumours(gs, this.ledger, s.humanIds, gs.phase, rand, (id) => (this.personalities[id] === "gossip" ? 2 : 1) * (this.traitsOf(id)?.chats ?? 1));
        passed.talks.forEach((r) =>
            talks.push({ round, week: gs.phase, day: this.currentDay(), kind: "rumour", aId: r.aId, bId: r.bId, aboutId: r.aboutId, agreed: r.believed, lines: r.lines, heardBy: [] })
        );
        this.tellAll(passed.news);
        this.spreadPowerSecrets(rand); // and who holds which secret power
        const players = nonEvictedHouseguests(gs).filter((hg) => s.humanIds.includes(hg.id));
        players.forEach((p) => {
            // you catch some of what's said around the house: more when it's about you (people get careless)
            const heard = talks.filter((t) => rand() < (t.aboutId === p.id ? 0.7 : 0.45));
            if (heard.length === 0 && talks.length > 0) heard.push(talks[Math.floor(rand() * talks.length)]);
            heard.forEach((t) => {
                t.heardBy.push(p.id);
                const a = getById(gs, t.aId).name;
                const b = getById(gs, t.bId).name;
                const about = t.aboutId === undefined ? "" : t.aboutId === p.id ? "you" : getById(gs, t.aboutId).name;
                const w = `(week ${gs.phase})`;
                if (t.kind === "scheme") {
                    this.noteIntel(p.id, t.aId, `👂 Overheard them telling ${b} they want ${about} out ${w}.`);
                    if (t.agreed) this.noteIntel(p.id, t.bId, `👂 Overheard them agreeing with ${a} to go after ${about} ${w}.`);
                } else if (t.kind === "vote") {
                    this.noteIntel(p.id, t.aId, `👂 Overheard them telling ${b} they're voting ${about} out ${w}.`);
                } else if (t.kind === "gossip" && t.aboutId !== undefined) {
                    this.noteIntel(p.id, t.aId, `👂 Overheard them ${t.good ? "saying nice things about" : "trashing"} ${about} to ${b} ${w}.`);
                } else if (t.kind === "rumour" && t.bId !== p.id) {
                    this.noteIntel(p.id, t.aId, `👂 Overheard them passing on a rumour about ${about} to ${b}${t.agreed ? `, and ${b} bought it` : ""} ${w}.`);
                } else if (t.kind === "tension") {
                    this.noteIntel(p.id, t.aId, `👂 Overheard them clashing with ${b} ${w}.`);
                } else if (t.kind === "interest" && t.interestId) {
                    this.learnInterest(p.id, t.aId, t.interestId);
                    this.learnInterest(p.id, t.bId, t.interestId);
                } else if (t.kind === "alliance" && t.allianceId !== undefined) {
                    const known = this.overheardBy(p.id);
                    const al = this.book.alliances.find((x) => x.id === t.allianceId);
                    if (al && !al.memberIds.includes(p.id) && !known.includes(al.id)) {
                        s.overheard = { ...(s.overheard || {}), [p.id]: [...known, al.id] };
                        this.noteIntel(p.id, t.aId, `👂 Overheard them and ${b} talking about their alliance, ${al.name} ${w}.`);
                    }
                }
            });
        });
        talks.forEach((t) => {
            // for the story: the first time two people find a love in common
            if (t.kind === "interest" && t.interestId && t.feelings && t.feelings.a > 0 && t.feelings.b > 0) this.bondMoment(t.aId, t.bId, t.interestId);
            if (this.watching)
                this.watchNote(`🗨️ ${getById(gs, t.aId).name} and ${getById(gs, t.bId).name}: ${t.lines.map((l) => `"${l.text}"`).join(" / ")}`);
        });
        s.houseTalk = [...(s.houseTalk || []), ...talks].slice(-HOUSE_TALK_KEEP);
    }

    // Splinter alliances form in secret, and double agents tip off one alliance about another's plans (see
    // botSplinters, doubleAgents). Players hear about a leak that reaches their alliance, and a leaker getting caught.
    protected splintersAndLeaks(gs: MutableGameState) {
        const s = this.state;
        const rand = () => Math.abs(rng().randomFloat());
        botSplinters(gs, s.book, s.humanIds, rand, this.watching ? (line) => this.watchNote(line) : undefined);
        doubleAgents(gs, s.book, s.humanIds, rand).forEach((leak) => {
            const from = s.book.alliances.find((a) => a.id === leak.fromId);
            const to = s.book.alliances.find((a) => a.id === leak.toId);
            if (!from || !to) return;
            const agent = this.player(leak.agentId).name;
            const w = `(week ${gs.phase})`;
            to.memberIds
                .filter((id) => s.humanIds.includes(id) && !this.player(id).isEvicted)
                .forEach((pid) => {
                    const target = pid === leak.targetId ? "you" : this.player(leak.targetId).name;
                    this.tell([pid], `🕵️ ${agent} tipped off ${to.name}: ${from.name} is going after ${target}.`);
                    this.noteIntel(pid, leak.agentId, `🕵️ Tipped off ${to.name} that ${from.name} is going after ${target} ${w}.`);
                    const known = this.overheardBy(pid);
                    if (!from.memberIds.includes(pid) && !known.includes(from.id)) s.overheard = { ...(s.overheard || {}), [pid]: [...known, from.id] };
                });
            if (leak.exposed)
                this.tell(
                    from.memberIds.filter((id) => s.humanIds.includes(id) && !this.player(id).isEvicted),
                    `🐍 ${agent} got caught leaking ${from.name}'s plans to ${to.name}. They're out of ${from.name}.`
                );
            this.watchNote(`🕵️ ${agent} leaked ${from.name}'s plan (${this.player(leak.targetId).name}) to ${to.name}${leak.exposed ? ", and got caught" : ""}.`);
        });
    }

    // A player told two houseguests opposite things about something they love or hate. If those two are close,
    // they compare notes, and the lie comes out: both trust the player less.
    protected checkInterestLies(gs: MutableGameState) {
        const s = this.state;
        const claims = (s.interestClaims || []).filter((c) => !c.caught && !getById(gs, c.botId).isEvicted && !getById(gs, c.playerId).isEvicted);
        const rand = () => Math.abs(rng().randomFloat());
        claims.forEach((c) => {
            if (c.caught) return;
            const other = claims.find(
                (d) => !d.caught && d.playerId === c.playerId && d.id === c.id && d.feel === -c.feel && d.botId !== c.botId
            );
            if (!other) return;
            const close = Math.min(getById(gs, c.botId).relationships[other.botId] ?? 0, getById(gs, other.botId).relationships[c.botId] ?? 0);
            if (close < 0.25 || rand() > 0.5) return;
            c.caught = other.caught = true;
            const a = getById(gs, c.botId).name;
            const b = getById(gs, other.botId).name;
            [c.botId, other.botId].forEach((botId) => {
                shiftTrust(this.ledger, botId, c.playerId, -0.12);
                shiftRelationship(gs, botId, c.playerId, -0.04);
            });
            this.tell(
                [c.playerId],
                `🤥 ${a} and ${b} got talking: you told ${a} you ${c.feel > 0 ? "love" : "can't stand"} ${interestName(c.id)}, and ${b} the opposite. Neither of them trusts you quite as much now.`
            );
            this.noteIntel(c.playerId, c.botId, `🤥 Caught you lying about ${interestName(c.id)} (week ${gs.phase}).`);
            this.noteIntel(c.playerId, other.botId, `🤥 Caught you lying about ${interestName(c.id)} (week ${gs.phase}).`);
        });
    }

    // How people play, and who can't stand what (see GAME_TRAITS in interests.ts): what's happened since the last
    // social block changes how they feel. Someone who hates liars takes a broken promise harder; someone who loves
    // loyalty warms to anyone who keeps their word; floaters, comp beasts, showmances, underdogs and big moves too.
    protected traitReactions(gs: MutableGameState) {
        const s = this.state;
        const seen = (s.traitSeen = s.traitSeen || { pledges: [], couples: [], moves: 0 });
        const alive = nonEvictedHouseguests(gs);
        const likes = (id: number, x: string) => this.interestsOf(id).likes.includes(x);
        const hates = (id: number, x: string) => this.interestsOf(id).dislikes.includes(x);
        const shift = (a: number, b: number, d: number) => {
            if (a !== b && !getById(gs, a).isEvicted && !getById(gs, b).isEvicted) shiftRelationship(gs, a, b, d);
        };
        // promises kept and broken
        this.ledger.pledges
            .filter((p) => (p.status === "kept" || p.status === "broken") && !seen.pledges.includes(p.id))
            .forEach((p) => {
                seen.pledges.push(p.id);
                if (p.status === "broken" && (p.known || this.isHuman({ id: p.toId }) === false)) {
                    if (hates(p.toId, "liars") || hates(p.toId, "backstabbers")) {
                        shift(p.toId, p.fromId, -0.08);
                        shiftTrust(this.ledger, p.toId, p.fromId, -0.08);
                    }
                } else if (p.status === "kept") {
                    if (likes(p.toId, "honesty")) shift(p.toId, p.fromId, 0.03);
                    if (likes(p.toId, "loyalty") && (p.kind === "final2" || p.kind === "safety" || p.kind === "veto")) shift(p.toId, p.fromId, 0.04);
                }
            });
        // backstabs and big moves
        const moves = (s.moves || []).slice(seen.moves);
        seen.moves = (s.moves || []).length;
        moves.forEach((m) =>
            alive.forEach((hg) => {
                if (m.kind === "backstab" && hates(hg.id, "backstabbers")) shift(hg.id, m.actorId, -0.04);
                if (m.weight >= 2 && likes(hg.id, "bigMoves")) shift(hg.id, m.actorId, 0.03);
            })
        );
        // new couples
        this.showmances.forEach((sm) => {
            const key = `${sm.a}:${sm.b}`;
            if (seen.couples.includes(key)) return;
            seen.couples.push(key);
            alive.forEach((hg) => {
                if (hates(hg.id, "showmances")) [sm.a, sm.b].forEach((id) => shift(hg.id, id, -0.04));
                if (likes(hg.id, "showmances")) [sm.a, sm.b].forEach((id) => shift(hg.id, id, 0.02));
            });
        });
        // every block: underdogs, floaters and comp beasts
        const noms = s.week.nomineeIds || [];
        const wins = (id: number) => compWins(getById(gs, id), s.history);
        alive.forEach((hg) =>
            alive.forEach((o) => {
                if (o.id === hg.id) return;
                if (likes(hg.id, "underdogs") && noms.includes(o.id)) shift(hg.id, o.id, 0.015);
                if (hates(hg.id, "floaters") && gs.phase >= 3 && wins(o.id) === 0) shift(hg.id, o.id, -0.01);
                if (hates(hg.id, "compBeasts") && wins(o.id) >= 3) shift(hg.id, o.id, -0.015);
            })
        );
    }

    // `playerId` found out how `aboutId` feels about an interest (if they feel anything): it goes in their notes.
    public learnInterest(playerId: number, aboutId: number, interestId: string) {
        if (playerId === aboutId || !this.isHuman({ id: playerId })) return;
        const x = this.interestsOf(aboutId);
        const feel = x.likes.includes(interestId) ? "love" : x.dislikes.includes(interestId) ? "hate" : null;
        if (!feel) return;
        const s = this.state;
        const known = (s.knownInterests = s.knownInterests || {});
        const mine = (known[playerId] = known[playerId] || {});
        const list = (mine[aboutId] = mine[aboutId] || []);
        if (list.includes(interestId)) return;
        list.push(interestId);
        this.noteIntel(playerId, aboutId, feel === "love" ? `💚 Loves ${interestName(interestId)}.` : `💔 Can't stand ${interestName(interestId)}.`);
    }

    // What a player knows about someone's likes and dislikes (everything, when watching the bots).
    public knownInterestsOf(playerId: number, aboutId: number): Interests {
        const x = this.interestsOf(aboutId);
        if (this.watching || playerId === aboutId) return x;
        const ids = ((this.state.knownInterests || {})[playerId] || {})[aboutId] || [];
        return { likes: x.likes.filter((id) => ids.includes(id)), dislikes: x.dislikes.filter((id) => ids.includes(id)) };
    }

    // ---------- house events (cooking night, movie night...): about every other week ----------

    // The event on in this social block, if there is one.
    public houseEventNow(): { id: string; joined: { [playerId: number]: boolean } } | undefined {
        const s = this.state;
        const e = s.houseEvent;
        return e && !e.done && e.round === (s.talkRound || 0) + 1 ? e : undefined;
    }

    // A player says whether they're going.
    public joinHouseEvent(join: boolean) {
        const actor = this.socialActor;
        const e = this.houseEventNow();
        if (!e || !actor || !this.isHuman(actor)) return;
        e.joined[actor.id] = !!join;
        this.save();
    }

    // Even weeks, now and then: an event for the next social block, around something enough of the house is into.
    protected scheduleHouseEvent(gs: MutableGameState) {
        const s = this.state;
        const week = gs.phase;
        const alive = nonEvictedHouseguests(gs);
        if (week % 2 !== 0 || alive.length <= 4 || (s.houseEvent && s.houseEvent.week === week)) return;
        if (Math.abs(rng().randomFloat()) > 0.8) return;
        const fans = (id: string) => alive.filter((hg) => eventInterests(id).some((x) => this.interestsOf(hg.id).likes.includes(x))).length;
        const options = Object.keys(INTEREST_EVENTS).filter((id) => fans(id) >= 2 && !(s.houseEvent && s.houseEvent.id === id));
        if (options.length === 0) return;
        const id = options.sort((a, b) => fans(b) - fans(a) || a.localeCompare(b))[Math.floor(Math.abs(rng().randomFloat()) * Math.min(3, options.length))];
        s.houseEvent = { id, round: (s.talkRound || 0) + 1, week, joined: {} };
        const ev = INTEREST_EVENTS[id];
        this.tell(s.humanIds, `${ev.emoji} Coming up: ${ev.name}. ${ev.pitch} Going is up to you.`);
    }

    // The event happens: whoever loves it has a great time with the others who do; whoever can't stand it sulks.
    // Players who went find out who loves and hates it. Saying you love it and not showing up gets noticed.
    protected resolveHouseEvent(gs: MutableGameState) {
        const s = this.state;
        const e = s.houseEvent;
        if (!e || e.done || e.round !== s.talkRound) return;
        e.done = true;
        const ev = INTEREST_EVENTS[e.id];
        const related = eventInterests(e.id);
        const feel = (id: number) => {
            const x = this.interestsOf(id);
            return related.some((r) => x.likes.includes(r)) ? 1 : related.some((r) => x.dislikes.includes(r)) ? -1 : 0;
        };
        const alive = nonEvictedHouseguests(gs);
        const went = alive.filter((hg) => {
            if (s.humanIds.includes(hg.id)) return !!e.joined[hg.id];
            const f = feel(hg.id);
            return Math.abs(rng().randomFloat()) < (f > 0 ? 0.9 : f < 0 ? 0.15 : 0.5);
        });
        const lovers = went.filter((hg) => feel(hg.id) > 0);
        const haters = went.filter((hg) => feel(hg.id) < 0);
        went.forEach((a) =>
            went.forEach((b) => {
                if (a.id >= b.id) return;
                const fa = feel(a.id);
                const fb = feel(b.id);
                const d = fa > 0 && fb > 0 ? 0.04 : fa < 0 || fb < 0 ? -0.01 : fa > 0 || fb > 0 ? 0.015 : 0.01;
                shiftRelationship(gs, a.id, b.id, d);
            })
        );
        // players who went saw who was into it
        went.filter((hg) => s.humanIds.includes(hg.id)).forEach((p) => {
            went.forEach((o) => related.forEach((r) => this.learnInterest(p.id, o.id, r)));
            const closer = lovers.filter((o) => o.id !== p.id).map((o) => o.name);
            this.tell(
                [p.id],
                `${ev.emoji} You went to ${ev.name}.${closer.length ? ` You got closer with ${listNames(closer)}.` : ""}${
                    haters.filter((o) => o.id !== p.id).length ? ` ${listNames(haters.filter((o) => o.id !== p.id).map((o) => o.name))} clearly didn't want to be there.` : ""
                }`
            );
        });
        // on the spot: a player who said they love it, and didn't come
        (s.interestClaims || [])
            .filter((c) => !c.caught && c.lie && c.feel > 0 && related.includes(c.id) && !e.joined[c.playerId] && went.some((hg) => hg.id === c.botId))
            .forEach((c) => {
                c.caught = true;
                shiftTrust(this.ledger, c.botId, c.playerId, -0.1);
                shiftRelationship(gs, c.botId, c.playerId, -0.03);
                const bot = getById(gs, c.botId).name;
                this.tell([c.playerId], `🤥 You told ${bot} you love ${interestName(c.id)}, then skipped ${ev.name}. ${bot} noticed.`);
                this.noteIntel(c.playerId, c.botId, `🤥 Caught you out about ${interestName(c.id)} (week ${gs.phase}).`);
            });
        const line = `${ev.emoji} ${ev.name}: ${lovers.length ? `${listNames(lovers.map((hg) => hg.name))} had a great time` : "a quiet one"}${
            haters.length ? `, and ${listNames(haters.map((hg) => hg.name))} sat through it, miserable` : ""
        }.`;
        this.feedPush(line);
        (s.moments = s.moments || []).push({ week: e.week === gs.phase ? e.week : gs.phase, text: line.replace(/^\S+ /, "") });
    }

    // Two houseguests found a love in common: the first time, it's in the season's story (two a week at most).
    protected bondMoment(aId: number, bId: number, interestId: string) {
        const s = this.state;
        const key = aId < bId ? `${aId}:${bId}` : `${bId}:${aId}`;
        const bonded = (s.bonded = s.bonded || []);
        if (bonded.includes(key)) return;
        bonded.push(key);
        const week = this.gameState.phase;
        const moments = (s.moments = s.moments || []);
        if (moments.filter((m) => m.week === week && m.text.includes("bonded")).length >= 2) return;
        moments.push({ week, text: `${this.player(aId).name} and ${this.player(bId).name} bonded over ${interestName(interestId)}.` });
    }

    // The relationship map (see relationshipMap.tsx). Watching: everything, as it really is. A player: only what
    // they know: how everyone seems to feel about them, the alliances they're in or have overheard, and what the
    // whole house can see (showmances, feuds).
    public relationshipMap(viewerId: number | null): RelationshipMap {
        const gs = this.gameState;
        const alive = nonEvictedHouseguests(gs);
        const isIn = (id: number) => alive.some((hg) => hg.id === id);
        const edges: MapEdge[] = [];
        const has = (a: number, b: number) => edges.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
        const all = viewerId === null || this.watching;
        if (all) {
            alive.forEach((x, i) =>
                alive.slice(i + 1).forEach((y) => {
                    const v = x.relationships[y.id] ?? 0;
                    if (Math.abs(v) >= MAP_MIN_ALL) edges.push({ a: x.id, b: y.id, value: v, kind: "feel" });
                })
            );
        } else {
            alive
                .filter((hg) => hg.id !== viewerId)
                .forEach((hg) => {
                    const v = this.feelingOf(viewerId!, hg.id);
                    if (Math.abs(v) >= MAP_MIN) edges.push({ a: viewerId!, b: hg.id, value: v, kind: "feel" });
                });
        }
        const known = this.book.alliances.filter(
            (a) => aliveMembers(gs, a).length >= 2 && (all || a.memberIds.includes(viewerId!) || this.overheardBy(viewerId!).includes(a.id))
        );
        if (!all)
            known.forEach((a) => {
                const ids = a.memberIds.filter(isIn);
                ids.forEach((x, i) => ids.slice(i + 1).forEach((y) => !has(x, y) && edges.push({ a: x, b: y, value: 0.5, kind: "ally" })));
            });
        this.showmances
            .filter((sm) => isIn(sm.a) && isIn(sm.b))
            .forEach((sm) => {
                const e = edges.find((x) => (x.a === sm.a && x.b === sm.b) || (x.a === sm.b && x.b === sm.a));
                if (e) e.kind = "showmance";
                else edges.push({ a: sm.a, b: sm.b, value: 0.6, kind: "showmance" });
            });
        this.rivalries
            .filter((r) => isIn(r.a) && isIn(r.b))
            .forEach((r) => {
                const e = edges.find((x) => (x.a === r.a && x.b === r.b) || (x.a === r.b && x.b === r.a));
                if (e) e.kind = "feud";
                else edges.push({ a: r.a, b: r.b, value: -0.7, kind: "feud" });
            });
        return {
            nodes: alive.map((hg) => ({ id: hg.id, name: hg.name, imageURL: hg.imageURL })),
            edges,
            alliances: known.map((a) => ({ id: a.id, name: a.name, memberIds: a.memberIds.filter(isIn) })),
            everything: all,
            viewerId: all ? null : viewerId,
        };
    }

    // What `playerId` overheard since their last social time.
    public overheardTalk(playerId: number): HouseTalk[] {
        const s = this.state;
        return (s.houseTalk || []).filter((t) => t.round === s.talkRound && t.heardBy.includes(playerId));
    }

    // ---------- the alliance group chat ----------

    public allianceChatLines(allianceId: number): ChatLine[] {
        return ((this.state.allianceChats || {})[allianceId] || { lines: [] }).lines;
    }

    // Talk to your alliance during alliance time: free, as much as you like. An empty message opens the chat (the
    // bots get talking among themselves the first time each block). Returns the lines added.
    public allianceChat(allianceId: number, text: string): ChatLine[] {
        const s = this.state;
        const actor = this.socialActor;
        const a = getAlliance(s.book, allianceId);
        if (!a || !actor || !this.isHuman(actor) || !a.memberIds.includes(actor.id)) return [];
        if (this.socialStageOf(actor.id) !== "alliance" || !this.allianceMeetsNow(a)) return []; // only while it meets
        const gs = this.gameState;
        const clean = String(text || "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, ALLIANCE_CHAT_MAX);
        const chats = (s.allianceChats = s.allianceChats || {});
        const chat = (chats[a.id] = chats[a.id] || { key: "", lines: [] });
        const block = `${gs.phase}:${s.step}`;
        const day = this.currentDay();
        const added: ChatLine[] = [];
        const say = (fromId: number, t: string) => {
            const l = { fromId, text: t, day };
            chat.lines.push(l);
            added.push(l);
        };
        const bots = a.memberIds.filter((id) => !this.isHuman({ id }) && !this.player(id).isEvicted);
        const name = (id: number) => (id === actor.id ? "you" : this.player(id).name);
        const n = chat.lines.length;
        const key = (botId: number, what: string) => `${s.seed}:${block}:${a.id}:${botId}:${n}:${what}`;
        const block_ = this.targetBlock();
        const exclude = this.targetExclude();
        // with the final nominees set, a bot that doesn't mind which goes has no pick of its own
        const pickOf = (botId: number) =>
            block_ && this.undecided(gs, this.player(botId), block_.map((id) => this.player(id))) ? null : botSuggestion(gs, a, botId, block_, exclude);
        this.reseed(`allianceChat:${a.id}:${n}`);
        const rand = () => Math.abs(rng().randomFloat());
        const speakers = (max: number) => shuffled(rand, bots).slice(0, max);

        if (chat.key !== block) {
            chat.key = block;
            chat.pitched = [];
            chat.asked = [];
            say(-1, `${a.name} · ${socialBlockName(s.step) || "alliance time"}, week ${gs.phase}`);
            this.allianceBanter(a, bots, say, pickOf, key, rand);
        }
        if (!clean) {
            this.trimChat(chat);
            this.save();
            return added;
        }
        say(actor.id, clean);
        a.memberIds.forEach((m) => this.noteRead(actor.id, m));
        if (bots.length === 0) {
            this.trimChat(chat);
            this.save();
            return added;
        }
        const outside = nonEvictedHouseguests(gs).filter((hg) => !a.memberIds.includes(hg.id));
        const everyone = nonEvictedHouseguests(gs).filter((hg) => hg.id !== actor.id);
        const intent = readGroupMessage(clean, mentionsIn(clean, everyone));
        const noms = (s.week.nomineeIds || []).filter((id) => !this.player(id).isEvicted);

        switch (intent.kind) {
            case "pick": {
                let first: number | null | undefined;
                let firstBy = -1;
                speakers(3).forEach((b) => {
                    const pick = pickOf(b);
                    if (pick === null || pick === undefined) say(b, chatLine("pickNone", key(b, "pick")));
                    else if (first === undefined || first === null) {
                        say(b, chatLine(this.offBlock(pick) ? "pickBackdoor" : "pick", key(b, "pick"), name(pick)));
                        first = pick;
                        firstBy = b;
                    } else if (pick === first) say(b, chatLine("pickAgree", key(b, "pick"), name(pick), this.player(firstBy).name));
                    else say(b, chatLine(this.offBlock(pick) ? "pickOtherBackdoor" : "pickOther", key(b, "pick"), name(pick), this.player(firstBy).name));
                });
                break;
            }
            case "vote": {
                speakers(3).forEach((b) => {
                    if (noms.length < 2) say(b, chatLine("voteNoNoms", key(b, "vote")));
                    else if (noms.includes(b)) say(b, chatLine("voteSelf", key(b, "vote")));
                    else if (b === s.week.hohId) say(b, chatLine("voteHoh", key(b, "vote")));
                    else {
                        const nomHgs = noms.map((id) => this.player(id));
                        const lead = (s.week.voteLeads || {})[b];
                        if (this.undecided(gs, this.player(b), nomHgs)) {
                            if (lead && noms.includes(lead.targetId)) say(b, chatLine("voteFollow", key(b, "vote"), name(lead.targetId), name(lead.byId)));
                            else say(b, chatLine("voteUndecided", key(b, "vote")));
                        } else say(b, chatLine("vote", key(b, "vote"), name(this.intendedVote(gs, this.player(b), nomHgs).id)));
                    }
                });
                break;
            }
            case "alliances": {
                // what each bot has picked up about alliances it isn't in (and you aren't either)
                const shared = new Set<string>();
                speakers(2).forEach((b) => {
                    const known = this.book.alliances.filter(
                        (o) =>
                            o.id !== a.id &&
                            !o.memberIds.includes(b) &&
                            !o.memberIds.includes(actor.id) &&
                            o.memberIds.filter((id) => !this.player(id).isEvicted).length >= 2 &&
                            !shared.has(`a${o.id}`)
                    );
                    const sharp = 0.35 + 0.1 * (this.traitsOf(b)?.chats ?? 1);
                    const real = known.length && rand() < sharp ? known[Math.floor(rand() * known.length)] : undefined;
                    if (real) {
                        shared.add(`a${real.id}`);
                        const names = real.memberIds.filter((id) => !this.player(id).isEvicted).map((id) => name(id));
                        say(b, chatLine("alliance", key(b, "alliance"), nameList(names)));
                        real.memberIds
                            .filter((id) => !this.player(id).isEvicted)
                            .forEach((id) =>
                                this.noteIntel(
                                    actor.id,
                                    id,
                                    `🤝 ${this.player(b).name} thinks ${nameList(names.filter((x) => x !== this.player(id).name))} ${
                                        names.length > 2 ? "are" : "is"
                                    } in an alliance with them (week ${gs.phase}).`
                                )
                            );
                        return;
                    }
                    // otherwise, what it's seen: the two outsiders who seem closest
                    let best: [number, number] | undefined;
                    let bestScore = 0.35;
                    outside.forEach((x) =>
                        outside.forEach((y) => {
                            if (x.id >= y.id || shared.has(`p${x.id}:${y.id}`)) return;
                            const score = ((x.relationships[y.id] ?? 0) + (y.relationships[x.id] ?? 0)) / 2;
                            if (score > bestScore) {
                                bestScore = score;
                                best = [x.id, y.id];
                            }
                        })
                    );
                    if (best && rand() < 0.75) {
                        shared.add(`p${best[0]}:${best[1]}`);
                        say(b, chatLine("pair", key(b, "pair"), name(best[0]), name(best[1])));
                        this.noteIntel(actor.id, best[0], `👀 ${this.player(b).name} says they're close with ${name(best[1])} (week ${gs.phase}).`);
                    } else say(b, chatLine("allianceNone", key(b, "alliance")));
                });
                break;
            }
            case "targets": {
                const about = intent.aboutId;
                if (about !== undefined) {
                    // who X is after: allies close to X know better; anyone can get it wrong
                    speakers(2).forEach((b, i) => {
                        if (b === about) return;
                        const x = this.player(about);
                        const real = x.hitList.find((e) => e.id !== about && !this.player(e.id).isEvicted);
                        const knows = 0.35 + 0.45 * Math.max(0, this.player(b).relationships[about] ?? 0) - 0.15 * i;
                        if (!real || rand() >= knows) {
                            say(b, chatLine("targetNone", key(b, "target")));
                            return;
                        }
                        const towardUs = a.memberIds.includes(real.id);
                        say(b, chatLine(towardUs ? "targetUs" : "targetOf", key(b, "target"), x.name, name(real.id)));
                        this.noteIntel(actor.id, about, `🎯 ${this.player(b).name} says they're after ${name(real.id)} (week ${gs.phase}).`);
                    });
                    break;
                }
                // who's after the alliance
                const threats = outside.filter((x) => {
                    const top = x.hitList.find((e) => e.id !== x.id && !this.player(e.id).isEvicted);
                    return top && a.memberIds.includes(top.id);
                });
                speakers(2).forEach((b) => {
                    const left = threats.filter((x) => !added.some((l) => l.text.includes(x.name)));
                    if (left.length === 0 || rand() > 0.7) {
                        say(b, chatLine("targetsUsNone", key(b, "target")));
                        return;
                    }
                    const x = left[Math.floor(rand() * left.length)];
                    const top = x.hitList.find((e) => e.id !== x.id && !this.player(e.id).isEvicted)!;
                    say(b, chatLine("targetUs", key(b, "target"), x.name, name(top.id)));
                    this.noteIntel(actor.id, x.id, `🎯 ${this.player(b).name} says they're after ${name(top.id)} (week ${gs.phase}).`);
                });
                break;
            }
            case "pitch": {
                const t = intent.targetId;
                if (a.memberIds.includes(t)) {
                    const b = bots.find((id) => id !== t) ?? bots[0];
                    say(b, chatLine("pitchMember", key(b, "pitch"), name(t)));
                    if (!this.isHuman({ id: t })) this.mutate((m) => shiftRelationship(m, t, actor.id, -0.08));
                    break;
                }
                const pitched = (chat.pitched = chat.pitched || []);
                const trust = (b: number) => trustOf(this.ledger, b, actor.id);
                const nomHgs = noms.map((id) => this.player(id));
                speakers(3).forEach((b) => {
                    const bot = this.player(b);
                    // no preference between the nominees: they'll take the player's word for it
                    if (noms.length >= 2 && noms.includes(t) && this.undecided(gs, bot, nomHgs)) {
                        say(b, chatLine("pitchFollow", key(b, "pitch"), name(t)));
                        s.week.voteLeads = { ...(s.week.voteLeads || {}), [b]: { targetId: t, byId: actor.id } };
                        return;
                    }
                    const already = pickOf(b) === t;
                    if (!already && pitched.includes(`${b}:${t}`)) return; // heard it already this block
                    pitched.push(`${b}:${t}`);
                    const likes = bot.relationships[t] ?? 0;
                    const odds = Math.max(0.05, Math.min(0.85, 0.2 + 0.4 * trust(b) + 0.15 - 0.5 * Math.max(0, likes)));
                    if (already || rand() < odds) {
                        say(b, chatLine("pitchYes", key(b, "pitch"), name(t)));
                        // won over: they like the target less (and their hit list follows)
                        if (!already) this.mutate((m) => shiftRelationship(m, b, t, -0.06));
                    } else say(b, chatLine("pitchNo", key(b, "pitch"), name(t)));
                });
                break;
            }
            case "opinion": {
                speakers(2).forEach((b) => {
                    if (b === intent.aboutId) return;
                    const v = apparentRelationship(
                        this.player(b).relationships[intent.aboutId] ?? 0,
                        this.personalities[b],
                        `${s.seed}:${gs.phase}:${b}:${intent.aboutId}:group`,
                        false
                    );
                    say(b, chatLine(v > 0.2 ? "opLike" : v > -0.2 ? "opMeh" : "opDislike", key(b, "op"), name(intent.aboutId)));
                });
                break;
            }
            case "power":
                speakers(1).forEach((b) => say(b, chatLine("power", key(b, "power"))));
                break;
            default:
                speakers(1).forEach((b) => say(b, chatLine("chat", key(b, "chat"))));
        }
        this.trimChat(chat);
        this.save();
        return added;
    }

    // The bots get talking when the alliance gets together: one floats a name, the others agree or push back, and
    // someone passes on what they've heard.
    // The nominations are in and `id` isn't on the block: going after them means a backdoor.
    protected offBlock(id: number): boolean {
        const noms = (this.state.week.nomineeIds || []).filter((n) => !this.player(n).isEvicted);
        return noms.length >= 2 && !noms.includes(id);
    }

    protected allianceBanter(
        a: Alliance,
        bots: number[],
        say: (fromId: number, t: string) => void,
        pickOf: (botId: number) => number | null,
        key: (botId: number, what: string) => string,
        rand: () => number
    ) {
        if (bots.length === 0) return;
        const order = shuffled(rand, bots);
        const lead = order[0];
        const leadPick = pickOf(lead);
        const name = (id: number) => (this.isHuman({ id }) && id === this.socialActor.id ? "you" : this.player(id).name);
        if (leadPick === null) {
            say(lead, chatLine("open", key(lead, "open")));
            return;
        }
        say(lead, `${chatLine("open", key(lead, "open"))} ${chatLine(this.offBlock(leadPick) ? "pickBackdoor" : "pick", key(lead, "openPick"), name(leadPick))}`);
        order.slice(1, 3).forEach((b) => {
            const pick = pickOf(b);
            if (pick === null) return;
            if (pick === leadPick) say(b, chatLine("pickAgree", key(b, "banter"), name(pick), this.player(lead).name));
            else {
                say(b, chatLine(this.offBlock(pick) ? "pickOtherBackdoor" : "pickOther", key(b, "banter"), name(pick), this.player(lead).name));
                // arguing it out moves them a little: apart if they can't agree, unless they get along
                this.mutate((m) => shiftRelationship(m, lead, b, (this.player(lead).relationships[b] ?? 0) > 0.4 ? 0.01 : -0.02));
            }
        });
        // and allies who agree get a bit closer
        if (order.length >= 2 && pickOf(order[1]) === leadPick) this.mutate((m) => shiftRelationship(m, lead, order[1], 0.02));
    }

    protected trimChat(chat: AllianceChatState) {
        if (chat.lines.length > CHAT_KEEP) chat.lines = chat.lines.slice(chat.lines.length - CHAT_KEEP);
    }

    public renameAlliance(allianceId: number, name: string) {
        const a = getAlliance(this.book, allianceId);
        if (!a) return;
        a.name = cleanName(name, this.book);
        this.save();
    }

    // Backstab: leak the alliance's plans to an outsider.
    public leak(allianceId: number, outsiderId: number): MoveOutcome[] {
        const a = getAlliance(this.book, allianceId);
        const actor = this.socialActor;
        if (!a) return [];
        this.reseed(`leak:${a.id}:${outsiderId}`);
        const members = a.memberIds.filter((m) => m !== actor.id);
        const out = this.mutate((gs) => leakAlliance(gs, this.book, a, actor.id, outsiderId));
        if (!a.memberIds.includes(actor.id)) this.tell(members, out[out.length - 1].text);
        out.forEach((o) => this.state.socialLog.push(`${o.good ? "👍" : "👎"} ${o.text}`));
        this.save();
        return out;
    }

    // Alliances that end up with exactly the same members become one (the strongest keeps its name).
    protected mergeTwinAlliances() {
        mergeTwins(this.state.gameState, this.state.book).forEach(({ into, merged }) => {
            const text = `🔗 ${merged.name} and ${into.name} have the same members now, so they're one alliance: ${into.name}.`;
            this.tellAlliance(into, text);
            this.watchNote(text);
        });
    }

    // Called by the alliance screen: merge one of the player's alliances into another of theirs. The bots who'd
    // be getting new allies have to agree. Once per pair a week.
    public mergeAlliances(intoId: number, otherId: number): MoveOutcome | null {
        const s = this.state;
        const into = getAlliance(this.book, intoId);
        const other = getAlliance(this.book, otherId);
        const actor = this.socialActor;
        if (!into || !other || into.id === other.id || !into.memberIds.includes(actor.id) || !other.memberIds.includes(actor.id)) return null;
        const key = [into.id, other.id].sort((a, b) => a - b).join(":");
        if ((s.week.mergeTries || []).includes(key)) return { text: `You already tried to merge ${into.name} and ${other.name} this week.`, good: false };
        s.week.mergeTries = [...(s.week.mergeTries || []), key];
        this.reseed(`merge:${key}`);
        const otherName = other.name;
        const out = this.mutate((gs) => proposeMerge(gs, this.book, actor.id, into, other, s.humanIds));
        this.tellAlliance(
            into,
            out.good ? `🔗 ${actor.name} merged ${otherName} into ${into.name}.` : `🔗 ${actor.name} wanted to merge ${otherName} and ${into.name}. It didn't happen.`,
            actor.id
        );
        if (out.good) this.watchNote(`🔗 ${otherName} merged into ${into.name}.`);
        s.socialLog.push(`${out.good ? "👍" : "👎"} ${out.text}`);
        this.save();
        return out;
    }

    public leave(allianceId: number): MoveOutcome | null {
        const a = getAlliance(this.book, allianceId);
        const actor = this.socialActor;
        if (!a) return null;
        const out = this.mutate((gs) => leaveAlliance(gs, this.book, a, actor.id));
        this.tellAlliance(a, `🚪 ${actor.name} walked out on ${a.name}.`, actor.id);
        this.state.socialLog.push(`👎 ${out.text}`);
        this.save();
        return out;
    }

    protected dissolve(a: Alliance) {
        this.state.book.alliances = this.state.book.alliances.filter((x) => x.id !== a.id);
        this.tellAlliance(a, `💔 ${a.name} has fallen apart.`);
        this.watchNote(`💔 ${a.name} has fallen apart.`);
    }

    // Called by the alliance screen when the current player is done: next player's turn.
    public endAlliance = () => {
        const s = this.state;
        const actor = this.socialActor;
        if (actor) s.approaches[actor.id] = [];
        const by = actor && this.socialTogether && s.socialBy ? s.socialBy[actor.id] : undefined;
        if (by) {
            if (by.stage !== "alliance") return;
            by.stage = "done";
            this.save();
            return this.run();
        }
        s.socialTurn++;
        s.socialStage = "social";
        s.actionsLeft = this.rules.actions;
        this.save();
        this.run();
    };

    // Before the Veto Ceremony, bot nominees beg a bot veto holder, and a bot HoH leans on them: the house sees it.
    // Whether there's anyone left to name as a replacement if the veto is used (not the nominees, the veto holder or
    // the HoH).
    protected vetoUsable(nomineeIds: number[], povId: number, hohId: number): boolean {
        const out = [...nomineeIds, povId, hohId];
        return nonEvictedHouseguests(this.gameState).some((hg) => !out.includes(hg.id));
    }

    protected vetoLobbying() {
        const s = this.state;
        const povId = s.week.povId;
        const noms = s.week.nomineeIds || [];
        if (povId === undefined || this.isHuman({ id: povId }) || noms.includes(povId)) return;
        const pov = this.player(povId);
        const bot = (id: number) => !this.isHuman({ id }) && !this.player(id).isEvicted;
        this.reseed("lobbying");
        noms.filter(bot).forEach((id) => {
            if (Math.abs(rng().randomFloat()) > 0.7) return;
            this.mutate((gs) => shiftRelationship(gs, id, povId, 0.02 * socialFactor(getById(gs, id))));
            this.feedPush(`🏅 ${this.player(id).name} spent the afternoon begging ${pov.name} to use the ${VETO}.`);
        });
        const hohId = s.week.hohId;
        if (hohId !== undefined && hohId !== povId && !s.week.secretHoh && bot(hohId) && Math.abs(rng().randomFloat()) < 0.6)
            this.feedPush(`👑 ${this.player(hohId).name} leaned on ${pov.name} to keep the nominations the same.`);
    }

    protected finishSocialBlock() {
        const s = this.state;
        const blockName = socialBlockName(s.step)!;
        this.reseed("bots");
        this.feedPush(
            ...houseFeed(
                s.gameState,
                {
                    humanIds: s.humanIds,
                    hohId: s.week.hohId,
                    secretHoh: s.week.secretHoh,
                    nomineeIds: s.week.nomineeIds || [],
                    showmances: this.showmances,
                    personalities: this.personalities,
                    rivalries: this.rivalries,
                },
                () => Math.abs(rng().randomFloat())
            )
        );
        if (s.step === Step.SocialVeto) this.vetoLobbying();
        let fought: number[] | null = null;
        const newCouples: Showmance[] = [];
        this.mutate((gs) => {
            // alliances that haven't met yet meet now (players who skipped alliance time don't get a say)
            s.book.alliances
                .filter((a) => !a.met && aliveMembers(gs, a).length >= 2 && this.allianceMeetsNow(a) && !this.allianceStandsDown(a))
                .forEach((a) => {
                    const result = holdMeeting(gs, a, s.humanIds, this.targetBlock(), this.targetExclude(), this.planBWeek);
                    this.tellAlliance(a, `🤝 ${a.name} met without you. ${result.lines[result.lines.length - 1]}`);
                    this.watchMeeting(gs, a, result);
                });
            s.book.alliances.filter((a) => a.chemistry <= 0).forEach((a) => this.dissolve(a));
            this.tellAll(compareNotes(gs, this.ledger, gs.phase));
            this.tellAll(checkRumours(gs, this.ledger, gs.phase));
            this.tellAll(exposeAllianceHoppers(gs, this.ledger, s.book));
            this.tellAll(walkedInOn(gs, s.book, s.humanIds));
            botRumours(gs, s.humanIds, (id) => (this.traitsOf(id) || { scheming: 1 }).scheming).forEach((r) => {
                if (r.known) reveal(this.ledger, r.fromId, r.aboutId, gs.phase);
                this.watchNote(`🗯️ ${getById(gs, r.fromId).name} spread a rumour about ${getById(gs, r.aboutId).name}${r.known ? ", and got caught" : ""}.`);
                this.tell(
                    [r.aboutId],
                    `🗯️ Someone's been spreading rumours about you${r.known ? `. Word is it was ${getById(gs, r.fromId).name}` : ""}.`
                );
            });
            const fight = botFight(gs, this.ledger, s.humanIds, (id) =>
                this.personalities[id] === "villain"
                    ? 2.5
                    : this.personalities[id] === "wildcard" || this.personalities[id] === "paranoid"
                    ? 1.5
                    : this.personalities[id] === "sweetheart"
                    ? 0.3
                    : 1
            );
            if (fight) {
                const a = getById(gs, fight.aId).name;
                const sides = sidesText(gs, fight.aId, fight.bId, fight.sides);
                this.watchNote(`💥 ${a} and ${getById(gs, fight.bId).name} blew up at each other. ${sides}`);
                if (this.isHuman({ id: fight.bId })) this.tell([fight.bId], `💥 ${a} blew up at you in front of everyone. ${sides}`);
                this.askOthersToPickSides(fight.aId, fight.bId, `💥 ${a} and ${getById(gs, fight.bId).name} blew up at each other. ${sides}`);
                fought = [fight.aId, fight.bId];
            }
            botSocialTime(
                gs,
                s.humanIds,
                (id) => {
                    const traits = this.traitsOf(id) || { chats: 1, scheming: 1 };
                    // Have-Nots don't get around the house much
                    return this.isHaveNot(id) ? { ...traits, chats: traits.chats * 0.4 } : traits;
                },
                this.watching ? (line) => this.watchNote(line) : undefined
            );
            this.houseConversations(gs);
            this.checkInterestLies(gs);
            this.traitReactions(gs);
            this.resolveHouseEvent(gs);
            this.scheduleHouseEvent(gs);
            this.wildcardSwings(gs);
            botShowmances(gs, this.showmances, s.humanIds, (id) => (this.personalities[id] === "charmer" ? 2 : 1)).forEach((sm) => {
                this.showmances.push(sm);
                newCouples.push(sm);
                this.watchNote(`💕 ${getById(gs, sm.a).name} and ${getById(gs, sm.b).name} are a showmance.`);
                this.tell(s.humanIds, `💕 The house is buzzing: ${getById(gs, sm.a).name} and ${getById(gs, sm.b).name} are a showmance.`);
            });
            botAllianceTime(
                gs,
                s.book,
                s.humanIds,
                this.watching ? (line) => this.watchNote(line) : undefined,
                // kindred spirits: shared tastes (and the same gender, a little) make someone a likelier ally
                (a, b) => 0.04 * compatibility(this.interestsOf(a), this.interestsOf(b)) + sameGenderPull(getById(gs, a), getById(gs, b))
            ).forEach((invite) => {
                s.approaches[invite.toId] = [
                    ...(s.approaches[invite.toId] || []),
                    { kind: "invite", fromId: invite.fromId, allianceId: invite.allianceId, name: invite.name },
                ];
            });
            this.splintersAndLeaks(gs);
            s.book.alliances.forEach((a) => {
                a.met = false;
                a.suggestions = {};
                a.backupSuggestions = {};
            });
        });
        // what the whole house saw: new couples, new feuds, and feuds that ended
        newCouples.forEach((sm) => this.feedPush(`💕 ${this.player(sm.a).name} and ${this.player(sm.b).name} are officially a showmance.`));
        if (fought) this.startRivalry(fought[0], fought[1]);
        this.settleRivalries();
        if (this.allianceTimeOpen() && s.step !== Step.SocialMorning) s.allianceMet = this.allianceSituation;
        // in pass-and-play, social moves are secret, so they don't go in the episode recap
        if (!this.multiplayer && s.socialLog.length > 0) {
            const log = [...s.socialLog];
            this.weekScenes.push(
                new Scene({
                    title: blockName,
                    gameState: s.gameState,
                    content: (
                        <div style={{ textAlign: "center" }}>
                            <h3 style={{ fontWeight: 700, fontSize: "1.3rem" }}>{blockName}</h3>
                            {log.map((line, i) => (
                                <p key={i}>{line}</p>
                            ))}
                            <NextEpisodeButton />
                        </div>
                    ),
                })
            );
        }
        s.socialLog = [];
        s.socialTurn = 0;
        s.socialStage = "social";
        s.actionsLeft = this.rules.actions;
        delete s.socialBy;
        if (this.watching) {
            const log = this.watchLog;
            this.watchLog = [];
            this.announce(`🔍 Behind the scenes: ${blockName}`, log.length > 0 ? log : ["A quiet one. Nobody made a move."]);
        }
        this.goTo(afterSocial(s.step));
    }

    // Watching: an alliance meeting, from the inside.
    protected watchMeeting(gs: GameState, a: Alliance, result: { targetId: number | null; backupId?: number | null }) {
        if (!this.watching) return;
        const members = listNames(aliveMembers(gs, a).map((m) => m.name));
        if (result.targetId === null) return this.watchNote(`🤝 ${a.name} (${members}) met, and couldn't agree on a target.`);
        const backup = result.backupId !== undefined && result.backupId !== null ? `, with ${getById(gs, result.backupId).name} as plan B` : "";
        this.watchNote(`🤝 ${a.name} (${members}) met and agreed to go after ${getById(gs, result.targetId).name}${backup}.`);
    }

    protected hohComp() {
        const s = this.state;
        const competitors = exclude(nonEvictedHouseguests(s.gameState), s.gameState.previousHOH || []);
        const title = "Head of Household Competition";
        const onWinner = (winnerId: number, worstFirst: number[]) => {
            const [gs, scene, hohs] = generateHohCompScene(s.gameState, { forcedWinners: [getById(s.gameState, winnerId)] });
            s.gameState = gs;
            s.week.hohId = hohs[0].id;
            this.settleThrowPromises("hoh", hohs[0].id);
            this.pawnMemories(hohs[0].id);
            if (!s.week.fast) this.pickHaveNots(worstFirst);
            if (!s.week.secretHoh) {
                this.feedPush(`👑 ${hohs[0].name} is the new ${HOH}.`);
                return this.showScene(scene, Step.AllianceHoh);
            }
            const yours = s.humanIds.length === 1 && this.isHuman(hohs[0]);
            this.showScene(
                this.textScene(`${HOH} Competition`, [
                    `🕶️ A new ${HOH} has been crowned… in secret.`,
                    `This week, nobody knows who the ${HOH} is, or who nominated them.`,
                    ...(yours ? ["🤫 It's you. Nobody else knows."] : []),
                ]),
                Step.AllianceHoh
            );
        };
        const choice = this.pickComp(competitors, true);
        if (choice === KNOCKOUT_ID) return this.runKnockout(title, competitors, onWinner);
        if (choice === TAINTED_WINE_ID) return this.runTaintedWine(title, competitors, onWinner);
        if (choice === MEMORY_DUEL_ID) return this.runMemoryDuel(title, competitors, onWinner);
        this.runComp(title, compById(choice), competitors, onWinner, "hoh");
    }

    // ---------- Have-Nots ----------

    // The worst scorers in the HoH comp are this week's Have-Nots. Until the next HoH comp (the week's end), they get
    // one social action per block, and a human Have-Not's screen goes grey, comps included. Only in the first half
    // of the season: once half the house is gone, no more Have-Nots.
    protected pickHaveNots(worstFirst: number[]) {
        const s = this.state;
        const all = s.gameState.houseguests;
        const halfGone = all.filter((hg) => hg.isEvicted).length * 2 >= all.length;
        const ids = halfGone ? [] : worstFirst.slice(0, haveNotCount(nonEvictedHouseguests(s.gameState).length));
        s.week.haveNots = ids;
        if (ids.length === 0) return;
        const names = listNames(ids.map((id) => this.player(id).name));
        this.feedPush(`🥫 ${names} ${ids.length === 1 ? "is" : "are"} this week's Have-Not${ids.length === 1 ? "" : "s"}.`);
        this.tell(ids, "🥫 You scored among the worst in the HoH comp, so you're a Have-Not this week: one social action per block, and the house in greyscale (comps too), until the next HoH comp.");
        this.announce("🥫 The Have-Nots", [
            `The worst scores in the ${HOH} competition: ${names}.`,
            `Until the next ${HOH} comp, they only have the energy for one social action at a time, and the house is in greyscale for them, comps included.`,
        ]);
    }

    // A Have-Not (who sees in greyscale) is in this comp: nothing played by colour.
    protected haveNotCompeting(competitors: Houseguest[]): boolean {
        return competitors.some((c) => this.isHaveNot(c.id) && !this.player(c.id).isEvicted);
    }

    public isHaveNot(id: number): boolean {
        return (this.state.week.haveNots || []).includes(id);
    }

    // ---------- the Battle Back ----------

    get battleBackSlot(): PowerSlot | undefined {
        return this.powers.slots.find((sl) => sl.id === "battleBack");
    }

    // Once a season, when the twist is on: right before the jury starts, the evicted houseguests compete to come back.
    protected battleBackDue(): boolean {
        const slot = this.battleBackSlot;
        return !!slot && !slot.used && battleBackDue(this.gameState, this.candidatesForBattleBack().length);
    }

    protected candidatesForBattleBack(): Houseguest[] {
        return battleBackCandidates(this.gameState).filter((hg) => !this.isRuleBreaker(hg.id));
    }

    protected battleBack() {
        const s = this.state;
        const slot = this.battleBackSlot;
        const candidates = this.candidatesForBattleBack();
        if (!slot || slot.used || candidates.length < 2) return this.goTo(Step.WeekStart);
        if (!this.locked("battleBackIntro")) {
            this.lock("battleBackIntro", true);
            this.announce("🔙 Battle Back", [
                "Before the next week begins, a twist: the evicted houseguests are coming back to the house…",
                `…for one competition. ${listNames(candidates.map((hg) => hg.name))} will battle it out, and the winner returns to the game.`,
            ]);
            return this.run();
        }
        const comp = compById(this.compChoice(() => pickQuickComp(s.gameState, this.compHistory, s.usedComps, this.rules.kinds, this.compLimits(candidates)).id));
        this.runComp("🔙 Battle Back Competition", comp, candidates, (winnerId) => {
            const back = this.player(winnerId);
            const wasJuror = back.isJury;
            this.mutate((gs) => {
                const hg = getById(gs, winnerId);
                hg.isEvicted = false;
                hg.isJury = false;
                hg.returns = (hg.returns || 0) + 1; // the season runs a week longer
                gs.nonEvictedHouseguests.add(winnerId);
                gs.remainingPlayers++;
            });
            slot.used = true;
            slot.holderId = winnerId;
            slot.week = s.gameState.phase + 1;
            this.feedPush(`🔙 ${back.name} won the Battle Back and is back in the house!`);
            this.logMove("move", winnerId, undefined, `${back.name} won the Battle Back and came back from eviction`, 3);
            this.addDiary(s.gameState.phase, winnerId, ["I got a second chance. I'm not wasting it."]);
            this.tell(
                this.state.humanIds.filter((id) => id !== winnerId),
                `🔙 ${back.name} won the Battle Back. They're back in the house, and they remember everything.`
            );
            this.tell([winnerId], "🔙 You won the Battle Back! You're back in the game. Everyone knows who sent you out.");
            this.showScene(
                this.textScene("🔙 Battle Back", [
                    `${back.name} has won the Battle Back!`,
                    `${back.name} walks back through the front door and rejoins the game${wasJuror ? ", giving up their seat on the jury" : ""}.`,
                    candidates.length > 2
                        ? `${listNames(candidates.filter((c) => c.id !== winnerId).map((c) => c.name))} stay evicted.`
                        : `${candidates.find((c) => c.id !== winnerId)!.name} stays evicted.`,
                ]),
                Step.WeekStart
            );
        });
    }

    // ---------- the diary room ----------

    protected addDiary(week: number, id: number, lines: string[]) {
        const s = this.state;
        s.diary = [...(s.diary || []), { week, id, lines }];
    }

    // What houseguests said in the diary room about the week that just ended.
    protected writeDiary(week: number, votes: { [voterId: number]: number }, evictedIds: number[]) {
        const s = this.state;
        const record = s.history.find((w) => w.week === week);
        const entries = diaryEntries({
            seed: s.seed,
            week,
            gameState: s.gameState,
            record,
            votes,
            evictedIds,
            playerIds: s.humanIds.filter((id) => !this.isRuleBreaker(id)),
            initialNoms: s.week.initialNoms || [],
            secretHoh: !!s.week.secretHoh,
            haveNots: s.week.haveNots || [],
            pledges: this.ledger.pledges,
            moves: (s.moves || []).filter((m) => m.week === week),
            hohRoomSafe: s.week.room ? s.week.room.promised || [] : [],
        });
        s.diary = [...(s.diary || []), ...entries];
    }

    public diaryOf(week?: number): DiaryEntry[] {
        // a player's own words take the place of what the diary room would have had them say
        const own = this.state.ownDiary || [];
        const auto = (this.state.diary || []).map((e) => {
            const mine = own.find((o) => o.week === e.week && o.id === e.id);
            return mine ? { ...e, lines: [mine.text], own: true } : e;
        });
        const extra = own
            .filter((o) => !auto.some((e) => e.week === o.week && e.id === o.id) && o.week < this.gameState.phase)
            .map((o) => ({ week: o.week, id: o.id, lines: [o.text], own: true }));
        return [...auto, ...extra].sort((a, b) => a.week - b.week).filter((e) => week === undefined || e.week === week);
    }

    // The diary room, in a player's own words: what they've written this week (they can change it until the
    // week's over), and what the cameras would ask them right now.
    public ownDiary(playerId: number): string {
        const e = (this.state.ownDiary || []).find((o) => o.week === this.gameState.phase && o.id === playerId);
        return e ? e.text : "";
    }

    public diaryPrompt(playerId: number): string {
        const s = this.state;
        const w = s.week;
        if (w.hohId === playerId) return "You're Head of Household. How does it feel, and who's going up?";
        if ((w.nomineeIds || []).includes(playerId)) return "You're on the block. What's going through your head?";
        if (w.povId === playerId) return "You won the Veto. What are you going to do with it?";
        const last = s.history[s.history.length - 1];
        if (last && last.evictedIds.some((id) => this.allyIds(playerId).includes(id) || last.ballots?.[playerId] === id))
            return `${listNames(last.evictedIds.map((id) => this.player(id).name))} just walked out the door. How are you feeling about it?`;
        return "How's your week in the house going? Tell the cameras.";
    }

    // A player writes (or rewrites) their diary room entry for this week. Free: it doesn't use a social action.
    public writeOwnDiary(text: string): boolean {
        const s = this.state;
        const actor = this.socialActor;
        const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, OWN_DIARY_MAX);
        const week = this.gameState.phase;
        const rest = (s.ownDiary || []).filter((o) => !(o.week === week && o.id === actor.id));
        s.ownDiary = clean ? [...rest, { week, id: actor.id, text: clean }] : rest;
        this.save();
        return !!clean;
    }

    // The whole season as text, to copy and share.
    public seasonRecapText(): string {
        const s = this.state;
        const gs = s.gameState;
        const log = gs.log[gs.phase] && gs.log[gs.phase][0];
        return recapText({
            gameState: gs,
            history: s.history,
            diary: this.diaryOf(),
            winnerId: log ? log.winner : undefined,
            battleBack: this.battleBackSlot && this.battleBackSlot.used ? { id: this.battleBackSlot.holderId!, week: this.battleBackSlot.week } : undefined,
        });
    }
}

export const OWN_DIARY_MAX = 280;

// Everyone's likes and dislikes for a season: a player's own, if their profile has them; otherwise dealt.
export function dealAllInterests(gs: GameState, seed: number): { [id: number]: Interests } {
    const out: { [id: number]: Interests } = {};
    gs.houseguests.forEach((hg) => (out[hg.id] = interestsFor(hg, `${seed}:interests:${hg.id}:${hg.name}`)));
    return out;
}
