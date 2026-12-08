import React from "react";
import { BigButton, Subtle, Title } from "../ui/common";
import { CompDefinition, CompProps, SimContext, SimResult } from "./compTypes";
import { Keypad, StageContext } from "./compUi";
import { AnswerBoards, BoardRow, boardsDoneAt } from "./compVideo";
import { clamp, Rand, randInt, seededRand } from "./random";

// Guess the Number: a secret number from 1 to 100, and everyone still guessing guesses at once. Every guess is shown
// once, with "higher" or "lower" (nobody's shown the guesses again: keeping track is up to you). The moment someone
// gets it, that number's over and they're through to the next round: they wait while the rest go again on a new
// number, until enough are through. Each round, half the field goes through (half plus one with an odd number: 10 in
// it: 5 go through; then 3, 2), and the rest are out. Down to two, the first to get it wins.
// Two (or more) getting it on the same guess all go through, if there's room; if there isn't, only they go again.
//
// How it fits a comp where everyone takes their own turn: what anyone hands in is, for each number they guessed on
// (in order), the guess they got it on (a bot's are worked out up front; on screen its wrong guesses are made up to
// fit). Once everyone's done, `settle` plays it out from those, the same way the screen did. Online, the players in it
// see each other's real guesses: each guess goes out as it's made, and a guess waits until everyone still guessing on
// that number has made theirs.

const SEQ = 17; // numbers anyone can guess on (base 8: 17 of them fit in a score)
const BASE = 8;
const NEVER = 7; // never got it (or, handed in: someone else got it first, on the guess before)
const MAX_TURN = 5; // a bot always has it by the fifth guess
// How wide the range of numbers still possible is, before each guess: everyone's guesses close it in this fast.
const WIDTHS = [100, 30, 9, 3, 1];
const SECRETS = 64;
const WAIT_MS = 60000; // online: how long a guess waits on a player who's gone quiet

// For each number guessed on, the guess it was got on, into what's handed in (always below zero).
export function encodeTurns(turns: number[]): number {
    let x = 0;
    for (let i = 0; i < SEQ; i++) x = x * BASE + (turns[i] === undefined ? 0 : clamp(Math.round(turns[i]), 1, NEVER));
    return -x;
}

export function decodeTurns(score: number): number[] {
    if (score >= 0) return [];
    let x = Math.round(-score);
    const turns: number[] = [];
    for (let i = 0; i < SEQ; i++) {
        turns.unshift(x % BASE);
        x = Math.floor(x / BASE);
    }
    const last = turns.reduce((n, t, i) => (t > 0 ? i + 1 : n), 0);
    return turns.slice(0, last);
}

// How many go through from a round with `field` in it: half; half plus one with an odd number (10: 5; 7: 4; 5: 3;
// 3: 2). Two: one.
export const throughCount = (field: number) => Math.max(1, Math.ceil(field / 2));

// One number: who was guessing, who got it first, and on which guess.
export interface Draw {
    guessers: number[];
    winners: number[];
    turn: number;
}

// Where it stands after these numbers: the round, who's in it, how many go through and who already has, who's
// guessing on the next number, who's out (and in which round), and how many numbers each has guessed on.
export interface Standing {
    round: number;
    field: number[];
    need: number;
    through: number[];
    guessers: number[];
    out: { [id: number]: number };
    played: { [id: number]: number };
    winner?: number;
}

export function standing(ids: number[], draws: Draw[]): Standing {
    let round = 0;
    let field = [...ids];
    let need = throughCount(field.length);
    let through: number[] = [];
    let guessers = [...field];
    const out: { [id: number]: number } = {};
    const played: { [id: number]: number } = {};
    ids.forEach((id) => (played[id] = 0));
    for (const d of draws) {
        if (field.length <= 1) break;
        d.guessers.forEach((id) => (played[id] = (played[id] || 0) + 1));
        if (through.length + d.winners.length <= need) {
            const now = [...through, ...d.winners];
            through = now;
            guessers = field.filter((id) => !now.includes(id));
        } else guessers = d.winners; // more got it than there's room for: only they go again
        if (through.length >= need) {
            const kept = through;
            const r = round;
            field.filter((id) => !kept.includes(id)).forEach((id) => (out[id] = r));
            field = kept;
            round++;
            need = throughCount(field.length);
            through = [];
            guessers = [...field];
        }
    }
    return { round, field, need, through, guessers, out, played, winner: field.length === 1 ? field[0] : undefined };
}

// Who got a number first, from the guess each one got it on. Everyone in it out of guesses (they never got it): the
// fewest guesses overall takes it, so there's always a winner.
function firstTo(guessers: number[], turnOf: (id: number) => number, total: (id: number) => number): number[] {
    const best = Math.min(...guessers.map(turnOf));
    const winners = guessers.filter((id) => turnOf(id) === best);
    if (best < NEVER || winners.length <= 1) return winners;
    return [[...winners].sort((a, b) => total(a) - total(b) || a - b)[0]];
}

// Final scores: the winner on top; anyone out, by the round they went out in.
const WON = 10000;

// The whole thing, played out from everyone's guesses, exactly as the screen plays it.
export function settleGuesses(results: { id: number; score: number }[]): { [id: number]: number } {
    const ids = results.map((r) => r.id);
    const turns: { [id: number]: number[] } = {};
    results.forEach((r) => (turns[r.id] = decodeTurns(r.score)));
    const draws: Draw[] = [];
    let s = standing(ids, draws);
    for (let guard = 0; s.winner === undefined && ids.length > 1 && guard < 500; guard++) {
        const now = s;
        const turnOf = (id: number) => turns[id][now.played[id]] || NEVER;
        const total = (id: number) => turns[id].reduce((a, t) => a + (t || NEVER), 0);
        draws.push({ guessers: now.guessers, winners: firstTo(now.guessers, turnOf, total), turn: Math.min(...now.guessers.map(turnOf)) });
        s = standing(ids, draws);
    }
    const scores: { [id: number]: number } = {};
    ids.forEach((id) => (scores[id] = id === s.winner || ids.length === 1 ? WON : 100 * ((s.out[id] ?? s.round) + 1)));
    return scores;
}

function secretsFrom(rand: Rand): number[] {
    return Array.from({ length: SECRETS }, () => randInt(rand, 1, 100));
}

// The guess a bot gets a number on: each guess, a one-in-(numbers left) shot, like anyone's.
function botTurn(skill: number, noise: Rand): number {
    const sharp = 0.8 + 0.4 * skill;
    for (let t = 1; t < MAX_TURN; t++) {
        if (noise() < Math.min(1, sharp / WIDTHS[t - 1])) return t;
    }
    return MAX_TURN;
}

function simulateGuessTheNumber(_ctx: SimContext, skill: number, noise: Rand): SimResult {
    return { score: encodeTurns(Array.from({ length: SEQ }, () => botTurn(skill, noise))) };
}

// A wrong guess, made up for someone who doesn't get it this guess: inside what's still possible (as far as it can
// be), landing near the edge of where the range should close to next.
function wrongGuess(noise: Rand, secret: number, lo: number, hi: number, nextWidth: number): number {
    const below = secret - lo; // wrong numbers still possible below the secret
    const above = hi - secret;
    if (below <= 0 && above <= 0) return secret > 1 && (secret === 100 || noise() < 0.5) ? secret - 1 : secret + 1;
    const goLow = above <= 0 || (below > 0 && noise() < below / (below + above));
    const room = goLow ? below : above;
    const near = Math.min(room, Math.max(1, Math.round(nextWidth * (0.3 + noise() * 0.7))));
    const d = randInt(noise, near, room);
    return goLow ? secret - d : secret + d;
}

// A guess, as it goes out to the other players: "number.guess.value".
const pickOf = (number: number, turn: number, guess: number) => `${number}.${turn}.${guess}`;
function guessIn(picks: (number | string)[] | undefined, number: number, turn: number): number | undefined {
    const head = `${number}.${turn}.`;
    const p = (picks || []).find((x) => typeof x === "string" && x.startsWith(head));
    return p === undefined ? undefined : Number(String(p).slice(head.length));
}

interface Shown {
    rows: BoardRow[];
    salt: number;
    verdict: string;
    over: boolean; // the number's over (someone got it)
}

function GuessTheNumber(props: CompProps) {
    const info = React.useContext(StageContext);
    const me = props.human.id;
    const [secrets] = React.useState(() => secretsFrom(props.rand));
    const [noise] = React.useState(() => seededRand(Math.floor(props.rand() * 1e9)));
    const [draws, setDraws] = React.useState<Draw[]>([]);
    const [turn, setTurn] = React.useState(1);
    const [mine, setMine] = React.useState<number[]>([]); // for each number the player guessed on: the guess they got it on
    const [range, setRange] = React.useState<[number, number]>([1, 100]); // for making up wrong guesses
    const [value, setValue] = React.useState("");
    const [shown, setShown] = React.useState<Shown | null>(null);
    const [pending, setPending] = React.useState<{ guess: number | null; since: number } | null>(null);
    const [waitLog, setWaitLog] = React.useState<string[]>([]); // numbers the others played while the player waited
    const [now, setNow] = React.useState(Date.now());
    const sent = React.useRef(0);

    // everyone else: bots and players done (their guesses known), and online, players still playing (their guesses
    // coming in)
    const known = props.opponents.map((o) => ({ id: o.hg.id, hg: o.hg, turns: decodeTurns(o.score), picks: o.picks }));
    const playing = info ? info.playing.filter((p) => !known.some((k) => k.id === p.hg.id)) : [];
    const blind = known.length === 0 && playing.length === 0 && props.participants.length > 1;
    const blindCount = Math.min(SEQ, Math.ceil(Math.log2(Math.max(2, props.participants.length))) + 3);
    const [ids] = React.useState<number[]>(() => [me, ...known.map((k) => k.id), ...playing.map((p) => p.hg.id)]);
    const s = blind ? standing([me, -1], []) : standing(ids, draws);
    const number = blind ? mine.length : draws.length;
    const secret = secrets[number % SECRETS];
    const faceOf = (id: number) =>
        id === me ? props.human : known.find((k) => k.id === id)?.hg ?? playing.find((p) => p.hg.id === id)?.hg ?? { name: "?", imageURL: "" };
    const nameOf = (id: number) => (id === me ? "You" : faceOf(id).name);
    const names = (list: number[]) => list.map(nameOf).join(", ");

    const { report } = props;
    React.useEffect(() => void report(encodeTurns([])), [report]); // so the guesses go out from the first one

    // someone else's guess on number `n` (their `p`th), guess `k`: undefined while it hasn't come in, NaN for a
    // made-up wrong one
    const theirGuess = (id: number, n: number, p: number, k: number): number | undefined => {
        const k1 = known.find((x) => x.id === id);
        if (k1) {
            const real = guessIn(k1.picks, n, k);
            if (real !== undefined) return real;
            return (k1.turns[p] || NEVER) === k ? secrets[n % SECRETS] : NaN;
        }
        const live = playing.find((x) => x.hg.id === id);
        return live ? guessIn(live.picks, n, k) : NaN;
    };
    const totalOf = (id: number) => (known.find((x) => x.id === id)?.turns || []).reduce((a, t) => a + (t || NEVER), 0);

    // where things stand, in words
    const verdictFor = (got: number[], next: Standing): string => {
        if (next.winner !== undefined)
            return next.winner === me ? `🏆 You got it: ${secret}. You're the last one standing!` : `🏆 ${nameOf(next.winner)} got it: ${secret}, and wins.`;
        const room = s.need - s.through.length;
        if (got.length > room) return `🤝 ${names(got)} got it on the same guess, with ${room === 1 ? "one spot" : `${room} spots`} left: ${got.includes(me) ? "you go" : "they go"} again.`;
        const lead = got.includes(me) ? `🎉 You got it: ${secret}! You're through to the next round.` : `✅ ${names(got)} got it: ${secret}. Through.`;
        if (next.out[me] !== undefined && s.out[me] === undefined) return `${lead} That's everyone through: you're out.`;
        if (next.round > s.round) return `${lead} That's the round: ${names(next.field)} go on.`;
        return lead;
    };

    // a guess: everyone still guessing on this number shows theirs. `guess`: the player's
    const resolve = (guess: number, force = false): boolean => {
        const k = turn;
        const guessers = blind ? [me] : s.guessers;
        const guesses: { [id: number]: number | null } = { [me]: guess };
        const [lo, hi] = range;
        const next = WIDTHS[Math.min(k, WIDTHS.length - 1)];
        for (const id of guessers) {
            if (id === me) continue;
            const g = theirGuess(id, number, s.played[id], k);
            if (g === undefined && !force) return false;
            guesses[id] = g === undefined ? null : Number.isNaN(g) ? wrongGuess(noise, secret, lo, hi, next) : g;
        }
        const got = guessers.filter((id) => guesses[id] === secret);
        let [nlo, nhi] = range;
        Object.values(guesses).forEach((x) => {
            if (x === null) return;
            if (x < secret) nlo = Math.max(nlo, x + 1);
            if (x > secret) nhi = Math.min(nhi, x - 1);
        });
        const over = got.length > 0;
        const arrow = (x: number) => (x < secret ? "⬆️" : "⬇️");
        const rows: BoardRow[] = guessers.map((id) => {
            const hg = faceOf(id);
            const base = { id, name: hg.name, imageURL: hg.imageURL, you: id === me };
            const g = guesses[id];
            if (g === null || g === undefined) return { ...base, answer: "…", correct: over ? false : undefined };
            if (g === secret) return { ...base, answer: `${secret} ✅`, correct: true };
            return { ...base, answer: `${g} ${arrow(g)}`, correct: over ? false : undefined };
        });
        setPending(null);
        if (props.pauseClock) props.pauseClock(true);
        let verdict: string;
        if (!over) {
            verdict = "Nobody's got it yet. Guess again!";
            setRange([nlo, nhi]);
        } else {
            // handed in: the guess the player got it on; someone else first, one more than theirs
            const all = [...mine, got.includes(me) ? k : Math.min(k + 1, NEVER)];
            setMine(all);
            report(encodeTurns(all));
            if (blind) verdict = `You got it: ${secret}, on guess ${k}!`;
            else {
                const draw = { guessers, winners: got, turn: k };
                verdict = verdictFor(got, standing(ids, [...draws, draw]));
                setDraws([...draws, draw]);
            }
        }
        setShown({ rows, salt: number * 10 + k, verdict, over });
        return true;
    };

    const submit = () => {
        const g = parseInt(value, 10);
        setValue("");
        if (!(g >= 1 && g <= 100)) return;
        if (props.recordAnswer) props.recordAnswer(sent.current++, false, pickOf(number, turn, g));
        if (!resolve(g)) setPending({ guess: g, since: Date.now() });
    };

    // the player's through (and waiting): the others play their numbers out, as far as their guesses are in. Returns
    // whether it got to the end of the round (or the end of the comp)
    const playOthers = (force = false): boolean => {
        let local = draws;
        const lines: string[] = [];
        for (let guard = 0; guard < 200; guard++) {
            const st = standing(ids, local);
            if (st.winner !== undefined || st.out[me] !== undefined || st.guessers.includes(me)) break;
            const n = local.length;
            // turn by turn, until someone gets it (or a guess hasn't come in yet)
            let got: number[] = [];
            let k = 1;
            for (; k <= NEVER && got.length === 0; k++) {
                const kk = k;
                const gs = st.guessers.map((id) => theirGuess(id, n, st.played[id], kk));
                if (gs.some((g) => g === undefined) && !force) {
                    if (lines.length) setWaitLog((log) => [...log, ...lines]);
                    if (local !== draws) setDraws(local);
                    return false;
                }
                got = st.guessers.filter((_id, i) => gs[i] === secrets[n % SECRETS]);
            }
            if (got.length === 0)
                got = firstTo(
                    st.guessers,
                    () => NEVER,
                    (id) => totalOf(id)
                );
            const draw = { guessers: st.guessers, winners: got, turn: k - 1 };
            const after = standing(ids, [...local, draw]);
            const room = st.need - st.through.length;
            lines.push(
                got.length > room
                    ? `🤝 Number ${n + 1}: ${names(got)} got it on the same guess: they go again.`
                    : `✅ Number ${n + 1}: ${names(got)} got it on guess ${k - 1}${after.winner === undefined ? ": through." : ", and wins."}`
            );
            local = [...local, draw];
        }
        if (lines.length) setWaitLog((log) => [...log, ...lines]);
        if (local !== draws) setDraws(local);
        return true;
    };

    // the player's through: they wait while the others play the round out (then press on to the next round)
    const [waitSince, setWaitSince] = React.useState<number | null>(null);
    const [waitDone, setWaitDone] = React.useState(false);
    // online: try again as the others' guesses come in (and stop waiting on anyone who's gone quiet)
    React.useEffect(() => {
        if (shown) return;
        if (pending) {
            if (resolve(pending.guess as number, Date.now() - pending.since > WAIT_MS)) return;
        } else if (waitSince !== null && !waitDone) {
            if (playOthers(Date.now() - waitSince > WAIT_MS)) return setWaitDone(true);
        } else return;
        const t = setTimeout(() => setNow(Date.now()), 1000);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pending, info, now, waitSince, waitDone, shown, draws]);

    const handIn = () => props.finish(encodeTurns(mine));

    const carryOn = () => {
        if (!shown) return;
        if (props.pauseClock) props.pauseClock(false);
        setShown(null);
        if (!shown.over) return setTurn(turn + 1);
        setTurn(1);
        setRange([1, 100]);
        if (blind ? mine.length >= blindCount : s.winner !== undefined || s.out[me] !== undefined) return handIn();
        if (!blind && !s.guessers.includes(me)) {
            setWaitLog([]);
            setWaitDone(false);
            setWaitSince(Date.now());
        }
    };

    if (shown) {
        const end = shown.over && (blind ? mine.length >= blindCount : s.winner !== undefined || s.out[me] !== undefined);
        const label = !shown.over ? "Next guess" : end ? "See how I did" : s.guessers.includes(me) || blind ? "Next number" : "Wait for the others";
        return (
            <div className="bbb-reveal" key={shown.salt} style={{ "--done": `${boardsDoneAt(shown.salt)}s` } as React.CSSProperties}>
                <Subtle>
                    Number {number + (shown.over ? 0 : 1)}, guess {turn}
                </Subtle>
                <AnswerBoards rows={shown.rows} salt={shown.salt} />
                <div className="bbb-reveal-late">
                    <Title>{shown.verdict}</Title>
                </div>
                <BigButton kind="success" onClick={carryOn}>
                    {label}
                </BigButton>
            </div>
        );
    }

    if (waitSince !== null) {
        const over = s.winner !== undefined || s.out[me] !== undefined;
        return (
            <div>
                <Title>✅ You're through. Waiting for the others…</Title>
                {waitLog.map((line, i) => (
                    <Subtle key={i}>{line}</Subtle>
                ))}
                {waitDone || over ? (
                    <>
                        <Subtle>{over ? (s.winner === me ? "🏆 You win!" : "") : `Round ${s.round + 1}: ${names(s.field)}. ${s.field.length <= 2 ? "The first to get it wins." : `${s.need} go through.`}`}</Subtle>
                        <BigButton kind="success" onClick={over ? handIn : () => setWaitSince(null)}>
                            {over ? "See how I did" : "Next round"}
                        </BigButton>
                    </>
                ) : (
                    <Subtle>⏳ Still guessing: {names(s.guessers)}</Subtle>
                )}
            </div>
        );
    }

    const others = s.guessers.filter((id) => id !== me);
    const waitingOn = pending ? others.filter((id) => theirGuess(id, number, s.played[id], turn) === undefined) : [];
    const left = s.need - s.through.length;
    return (
        <div>
            <Title>
                {blind ? "" : `Round ${s.round + 1} · `}Number {number + 1}, guess {turn}
            </Title>
            {blind ? (
                <Subtle>Guess a number from 1 to 100.</Subtle>
            ) : s.field.length <= 2 ? (
                <Subtle>Last two: the first to get it wins.</Subtle>
            ) : (
                <Subtle>
                    Guessing: you and {names(others)}. The first to get it is through ({left} more {left === 1 ? "spot" : "spots"} this round).
                    {s.through.length > 0 && ` Through already: ${names(s.through)}.`}
                </Subtle>
            )}
            {turn > 1 && <Subtle>Remember the guesses: nobody will show you them again.</Subtle>}
            {pending ? (
                <Subtle>⏳ Waiting for {names(waitingOn)} to guess…</Subtle>
            ) : (
                <Keypad value={value} onChange={setValue} onSubmit={submit} maxLength={3} submitLabel="Guess" />
            )}
        </div>
    );
}

// Final scores are settled (0 and up); what anyone hands in before that stays hidden.
export function formatGuess(score: number): string {
    if (score < 0) return "🤫";
    if (score >= WON) return "🏆 last one standing";
    return `out in round ${Math.floor(score / 100)}`;
}

export const GuessTheNumberComp: CompDefinition = {
    id: "guess-the-number",
    name: "Guess the Number",
    emoji: "💯",
    kind: "luck",
    rules:
        "A secret number from 1 to 100, and everyone guesses at once. Every guess is shown once, with higher or lower: keep track of them yourself. " +
        "The moment someone gets it, they're through to the next round, and the rest go again on a new number. Each round, half of you go through (half plus one with an odd number: 10 of you: 5; then 3, 2); the rest are out. " +
        "Down to two, the first to get it wins. Get it on the same guess as someone else and you both go through, if there's room; if not, just you two go again.",
    maxSeconds: 900,
    Component: GuessTheNumber,
    simulate: simulateGuessTheNumber,
    botScore: (p) => encodeTurns(Array(SEQ).fill(clamp(Math.round(5 - 2 * p), 1, MAX_TURN))),
    format: formatGuess,
    staged: true, // online: the players in it see each other's guesses as they come in
    settle: settleGuesses,
};
