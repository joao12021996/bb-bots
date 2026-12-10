import { SharedSeason, StoryComp } from "./seasonShare";
import { listNames } from "../utils/listStrings";

// A finished season, written up as a story: a chapter a week (the comps and their scores, who went up, what the
// veto did, how the vote went, what everyone told the diary room), then the finale. Everything in it comes from the
// season itself (see SharedSeason); the wording varies, the same way every time for the same season.

export interface StoryChapter {
    key: string;
    index?: number; // which of the season's weeks it is (see momentsOf); none for the finale
    label: string; // "Week 3", "Finale"
    title: string;
    paragraphs: string[];
    quotes: { id: number; text: string }[];
    hoh?: number;
    noms: number[];
    evicted: number[];
    pov?: number;
    comps: StoryComp[];
}

export interface StoryRow {
    id: number;
    placement: number;
    hoh: number;
    veto: number;
    wins: number; // every comp won
    block: number; // weeks on the block after the veto ceremony
}

export interface SeasonStory {
    title: string;
    subtitle: string;
    facts: { value: string; label: string }[];
    chapters: StoryChapter[];
    rows: StoryRow[];
}

function hash(text: string): number {
    let h = 7;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
    return Math.abs(h);
}

function pick(key: string, options: string[]): string {
    return options[hash(key) % options.length];
}

type Role = "hoh" | "veto" | "breaker" | "battleBack" | "other";

function roleOf(title: string): Role {
    if (/battle back/i.test(title)) return "battleBack";
    if (/block breaker/i.test(title)) return "breaker";
    if (/veto/i.test(title)) return "veto";
    if (/head of household|hoh/i.test(title)) return "hoh";
    return "other";
}

export function writeStory(season: SharedSeason): SeasonStory {
    const story = season.story;
    const name = (id: number | undefined) => (id === undefined || !season.cast[id] ? "Someone" : season.cast[id].name);
    const names = (ids: number[]) => listNames(ids.map(name));
    const weekNos = story && story.weekNos.length === season.weeks.length ? story.weekNos : season.weeks.map((_, i) => i + 1);
    const comps = story ? story.comps : [];
    const diary = story ? story.diary : [];
    const players = new Set(season.players);
    const isPlayer = (id: number | undefined) => id !== undefined && players.has(id);

    // "Wilder won Head of Household in Guess the Number 💯 (🏆 last one standing). Koa came closest (out in round 2)."
    const compLine = (c: StoryComp, what: string, key: string): string => {
        const [w, r] = c.order;
        const game = c.name ? ` in ${c.name}${c.emoji ? ` ${c.emoji}` : ""}` : "";
        const s0 = c.scores[0] ? ` (${c.scores[0]})` : "";
        let line = `${name(w)} won ${what}${game}${s0}.`;
        if (r !== undefined)
            line += ` ${pick(`${key}:close`, [`${name(r)} came closest`, `${name(r)} was right behind`, `${name(r)} finished second`])}${c.scores[1] ? ` (${c.scores[1]})` : ""}.`;
        const last = c.order[c.order.length - 1];
        if (c.order.length >= 4 && last !== w && last !== r) line += ` ${pick(`${key}:last`, [`${name(last)} finished last.`, `${name(last)} never got going and came last.`])}`;
        return line;
    };

    const chapters: StoryChapter[] = season.weeks.map((w, i) => {
        const weekNo = weekNos[i];
        const key = `${weekNo}`;
        const mine = comps.filter((c) => c.week === weekNo);
        const comp = (role: Role) => mine.find((c) => roleOf(c.title) === role);
        const first = story && story.firstNoms[i] && story.firstNoms[i].length > 0 ? story.firstNoms[i] : w.noms;
        const p: string[] = [];

        // Head of Household, and the nominations
        const hohComp = comp("hoh");
        if (hohComp && w.hoh !== undefined && hohComp.order[0] === w.hoh) p.push(compLine(hohComp, "Head of Household", `${key}:hoh`));
        else if (w.hoh !== undefined) p.push(`${name(w.hoh)} became Head of Household.`);
        if (w.hoh !== undefined && first.length > 0)
            p.push(
                pick(`${key}:noms`, [
                    `At the nomination ceremony, ${name(w.hoh)} named ${names(first)}.`,
                    `${name(w.hoh)} put ${names(first)} on the block.`,
                    `Up went ${names(first)}: ${name(w.hoh)}'s nominations.`,
                ])
            );

        // the veto, and what it changed
        const vetoComp = comp("veto");
        if (vetoComp && w.pov !== undefined && vetoComp.order[0] === w.pov) p.push(compLine(vetoComp, "the Power of Veto", `${key}:pov`));
        else if (w.pov !== undefined) p.push(`${name(w.pov)} won the Power of Veto.`);
        const offBlock = first.filter((id) => !w.noms.includes(id) && id !== w.breaker);
        const replacements = w.noms.filter((id) => !first.includes(id));
        if (w.pov !== undefined) {
            if (offBlock.length > 0 && offBlock[0] === w.pov) p.push(pick(`${key}:self`, [`${name(w.pov)} used it on themselves.`, `${name(w.pov)} took themselves off the block.`]));
            else if (offBlock.length > 0) p.push(pick(`${key}:use`, [`${name(w.pov)} used it to save ${name(offBlock[0])}.`, `${name(w.pov)} pulled ${name(offBlock[0])} off the block.`]));
            else if (replacements.length === 0 || w.breaker !== undefined)
                p.push(pick(`${key}:keep`, [`${name(w.pov)} kept the nominations the same.`, `${name(w.pov)} left the veto unused.`]));
        }
        // the Block Breaker: its winner comes off the block
        const breakerComp = comp("breaker");
        if (w.breaker !== undefined) {
            if (breakerComp && breakerComp.order[0] === w.breaker) p.push(compLine(breakerComp, "the Block Breaker", `${key}:bb`) + ` That took ${name(w.breaker)} off the block.`);
            else p.push(`${name(w.breaker)} won the Block Breaker and came off the block.`);
        }
        if (replacements.length > 0 && w.hoh !== undefined)
            p.push(`${name(w.hoh)} named ${names(replacements)} as the replacement${replacements.length > 1 ? "s" : ""}.`);

        // life in the house that week
        const around = ((story && story.moments) || []).filter((m) => m.week === weekNo).map((m) => m.text);
        if (around.length > 0) p.push(around.join(" "));

        // eviction night
        const out = w.evicted[0];
        const idx = out === undefined ? -1 : w.noms.indexOf(out);
        const votes = idx >= 0 && w.votes.length === w.noms.length ? w.votes : [];
        const tie = votes.length >= 2 && [...votes].sort((a, b) => b - a)[0] === [...votes].sort((a, b) => b - a)[1];
        const unanimous = votes.length >= 2 && votes.filter((v, j) => j !== idx).every((v) => v === 0) && votes[idx] > 0;
        if (out !== undefined) {
            const count = votes.length === 2 ? `${votes[idx]} to ${votes[1 - idx]}` : votes.length ? `${votes[idx]} of ${votes.reduce((a, b) => a + b, 0)} votes` : "";
            if (tie) p.push(`The vote tied, ${count}. ${w.hoh !== undefined ? `${name(w.hoh)} broke the tie, and ` : ""}${name(out)} went home.`);
            else if (unanimous) p.push(pick(`${key}:una`, [`Nobody voted to keep ${name(out)}: out, ${count}.`, `It was unanimous. ${name(out)} was evicted, ${count}.`]));
            else if (count) p.push(pick(`${key}:out`, [`By a vote of ${count}, ${name(out)} was evicted.`, `${name(out)} was evicted, ${count}.`, `The house voted, ${count}, and ${name(out)} had to go.`]));
            else p.push(`${name(out)} was evicted.`);
            if (w.evicted.length > 1) p.push(`${names(w.evicted.slice(1))} went with them.`);
        }

        // a Battle Back the following week
        const bb = story && story.battleBack;
        const back = bb && bb.week === weekNo + 1 ? bb.id : undefined;
        if (back !== undefined) {
            const bbComp = comps.find((c) => roleOf(c.title) === "battleBack" && c.order[0] === back);
            p.push(`Then a twist: ${bbComp ? compLine(bbComp, "the Battle Back", `${key}:back`) : `${name(back)} won the Battle Back.`} ${name(back)} walked back into the house.`);
        }

        const player = Array.from(players).find(() => true);
        const title = (() => {
            if (w.hoh !== undefined && w.hoh === w.pov) return `${name(w.hoh)} runs the house`;
            if (tie) return "A house divided";
            if (back !== undefined) return "A second chance";
            if (out !== undefined && replacements.includes(out)) return "Through the back door";
            if (isPlayer(w.hoh)) return `${name(w.hoh)} takes control`;
            if (out !== undefined && isPlayer(out)) return `The end of the road for ${name(out)}`;
            if (player !== undefined && w.noms.includes(player) && !w.evicted.includes(player)) return `${name(player)} survives the block`;
            if (unanimous) return "No contest";
            if (offBlock.length > 0) return "The veto changes everything";
            return out !== undefined ? pick(`${key}:title`, [`Goodbye, ${name(out)}`, `${name(out)} goes home`, `The last days of ${name(out)}`]) : `Week ${weekNo}`;
        })();
        return {
            key: `week-${weekNo}`,
            index: i,
            label: `Week ${weekNo}`,
            title,
            paragraphs: p,
            quotes: diary.filter((d) => d.week === weekNo).map((d) => ({ id: d.id, text: d.text })),
            hoh: w.hoh,
            noms: w.noms,
            evicted: w.evicted,
            pov: w.pov,
            comps: mine,
        };
    });

    // the finale: the final Head of Household, the last cut, and the jury
    const lastWeek = weekNos.length > 0 ? weekNos[weekNos.length - 1] : 0;
    const winner = season.winner;
    const runnerUp = season.runnerUp;
    const third = season.placements.findIndex((pl) => pl === 3);
    const finaleComps = comps.filter((c) => c.week > lastWeek && roleOf(c.title) !== "battleBack");
    const fp: string[] = [];
    const finalThree = [winner, runnerUp, third >= 0 ? third : undefined].filter((x): x is number => x !== undefined);
    if (finalThree.length === 3) fp.push(`Three were left: ${names(finalThree)}.`);
    finaleComps.forEach((c, i) => fp.push(compLine(c, `the ${c.title.replace(/ competition$/i, "") || "comp"}`, `finale:${i}`)));
    const finalHoh = finaleComps.length > 0 ? finaleComps[finaleComps.length - 1].order[0] : undefined;
    if (finalHoh !== undefined && third >= 0 && finalHoh !== third)
        fp.push(`With the only vote that mattered, ${name(finalHoh)} cut ${name(third)}, and took ${name(finalHoh === winner ? runnerUp : winner)} to the final two.`);
    if (winner !== undefined && runnerUp !== undefined && season.jury.length > 0) {
        const forW = season.jury.filter(([, v]) => v === winner).map(([j]) => j);
        const forR = season.jury.filter(([, v]) => v === runnerUp).map(([j]) => j);
        fp.push(`The jury had the last word. ${forW.length ? `${names(forW)} voted for ${name(winner)}` : `Nobody voted for ${name(winner)}`}${forR.length ? `; ${names(forR)} voted for ${name(runnerUp)}` : ""}.`);
        fp.push(`By a vote of ${forW.length} to ${forR.length}, ${name(winner)} won the season.`);
    } else if (winner !== undefined) fp.push(`${name(winner)} won the season.`);
    if (fp.length > 0 || diary.some((d) => d.week > lastWeek))
        chapters.push({
            key: "finale",
            label: "Finale",
            title: winner !== undefined ? `${name(winner)} wins` : "The finale",
            paragraphs: fp,
            quotes: diary.filter((d) => d.week > lastWeek).map((d) => ({ id: d.id, text: d.text })),
            noms: [],
            evicted: [],
            comps: finaleComps,
        });

    // the numbers
    const rows: StoryRow[] = season.cast.map((_, id) => ({
        id,
        placement: season.placements[id] || season.cast.length,
        hoh: season.weeks.filter((w) => w.hoh === id).length + (finalHoh === id ? 1 : 0),
        veto: season.weeks.filter((w) => w.pov === id).length,
        wins: comps.filter((c) => c.order[0] === id).length,
        block: season.weeks.filter((w) => w.noms.includes(id)).length,
    }));
    rows.sort((a, b) => a.placement - b.placement || a.id - b.id);

    const winnerRow = rows.find((r) => r.id === winner);
    const firstBlock = winner === undefined ? -1 : season.weeks.findIndex((w) => w.noms.includes(winner));
    const subtitle =
        winner === undefined
            ? `${season.cast.length} houseguests, ${season.weeks.length} weeks.`
            : firstBlock >= 0
            ? `${season.cast.length} houseguests, ${chapters.length} chapters, one winner. ${name(winner)} was on the block in week ${weekNos[firstBlock]}, and walked out with the win.`
            : `${season.cast.length} houseguests, ${chapters.length} chapters, one winner. ${name(winner)} never once sat on the block after the veto.`;
    const ties = chapters.filter((c) => c.title === "A house divided").length;
    const facts = [
        ...(winnerRow
            ? [
                  { value: String(winnerRow.hoh), label: `${winnerRow.hoh === 1 ? "Head of Household win" : "Head of Household wins"} for ${name(winner)}` },
                  { value: String(winnerRow.veto), label: `${winnerRow.veto === 1 ? "veto" : "vetoes"} won by ${name(winner)}` },
              ]
            : []),
        ...(comps.length > 0 ? [{ value: String(comps.length), label: "competitions played" }] : []),
        ...(ties > 0 ? [{ value: String(ties), label: ties === 1 ? "eviction decided by a tie" : "evictions decided by a tie" }] : []),
    ];
    return { title: winner !== undefined ? `The Season of ${name(winner)}` : "The Season", subtitle, facts, chapters, rows };
}

// ---------- the week's big moments, to draw (see seasonStoryView.tsx) ----------

export type StoryMoment =
    | { kind: "vetoSave"; by: number; saved: number; replacement?: number } // by === saved: they saved themselves
    | { kind: "backdoor"; hoh?: number; target: number } // went up as the replacement, and went home
    | { kind: "breaker"; id: number } // won the Block Breaker and came off the block
    | { kind: "battleBack"; id: number }
    | { kind: "vote"; tally: { id: number; votes: number }[]; close: boolean; unanimous: boolean };

// What's worth a picture in week `k` of the season (as `season.weeks`).
export function momentsOf(season: SharedSeason, k: number): StoryMoment[] {
    const w = season.weeks[k];
    if (!w) return [];
    const out: StoryMoment[] = [];
    const first = (season.story && season.story.firstNoms[k]) || w.noms;
    const saved = first.filter((id) => !w.noms.includes(id) && id !== w.breaker);
    const added = w.noms.filter((id) => !first.includes(id));
    if (w.pov !== undefined && saved.length > 0) out.push({ kind: "vetoSave", by: w.pov, saved: saved[0], replacement: added[0] });
    w.evicted.filter((id) => added.includes(id)).forEach((id) => out.push({ kind: "backdoor", hoh: w.hoh, target: id }));
    if (w.breaker !== undefined && first.includes(w.breaker)) out.push({ kind: "breaker", id: w.breaker });
    const weekNo = season.story ? season.story.weekNos[k] : undefined;
    const bb = season.story && season.story.battleBack;
    if (bb && weekNo !== undefined && bb.week === weekNo) out.push({ kind: "battleBack", id: bb.id });
    const total = w.votes.reduce((a, b) => a + b, 0);
    if (total >= 2 && w.votes.length === w.noms.length) {
        const tally = w.noms.map((id, i) => ({ id, votes: w.votes[i] })).sort((a, b) => b.votes - a.votes);
        const close = tally.length > 1 && tally[0].votes - tally[1].votes <= 1;
        const unanimous = tally.filter((t) => t.votes > 0).length === 1;
        if (close || unanimous) out.push({ kind: "vote", tally, close, unanimous });
    }
    return out;
}

// The jury vote, by finalist, the winner first.
export function juryVoteOf(season: SharedSeason): { id: number; jurors: number[] }[] {
    const finalists = Array.from(new Set(season.jury.map(([, f]) => f)));
    [season.winner, season.runnerUp].forEach((id) => id !== undefined && !finalists.includes(id) && finalists.push(id));
    return finalists
        .map((id) => ({ id, jurors: season.jury.filter(([, f]) => f === id).map(([j]) => j) }))
        .sort((a, b) => (a.id === season.winner ? -1 : b.id === season.winner ? 1 : b.jurors.length - a.jurors.length));
}
