import React from "react";
import { Subtle, Title } from "../ui/common";
import { CompDefinition, CompProps, SimContext, SimResult } from "./compTypes";
import { useAnimationFrame } from "./compUi";
import { gaussian, Rand, sample, seededRand } from "./random";

// ---------------- Number Crunch ----------------
// Two big numbers and four small ones, and a three-digit target. Add, subtract, multiply and divide your way as
// close to it as you can: each number once, every answer a whole number above zero, and any answer can be used
// again. Three targets, 45 seconds each. Hitting it exactly is best, getting close still counts: the lowest total
// distance wins, and the quickest breaks a tie.

export const CRUNCH_ROUNDS = 3;
export const CRUNCH_SECONDS = 45;
export const CRUNCH_BIG = [25, 50, 75, 100];
const CRUNCH_BETWEEN = 3.5; // seconds showing the answer between targets
const CRUNCH_MAX_VALUE = 20000; // the solver doesn't bother with anything bigger on the way

export type Op = "+" | "−" | "×" | "÷";
export const OPS: Op[] = ["+", "−", "×", "÷"];

// a + b and so on, or null when it isn't allowed: nothing below one, no fractions
export function applyOp(a: number, op: Op, b: number): number | null {
    if (op === "+") return a + b;
    if (op === "−") return a - b > 0 ? a - b : null;
    if (op === "×") return a * b;
    return b > 0 && a % b === 0 ? a / b : null;
}

// How a number was made: a number on the board, or two made ones with an operation between them.
type Made = number | [Made, Op, Made];

export function showMade(m: Made, top: boolean = true): string {
    if (typeof m === "number") return `${m}`;
    const text = `${showMade(m[0], false)} ${m[1]} ${showMade(m[2], false)}`;
    return top ? text : `(${text})`;
}

// Every number the board can make (using any of its numbers, each at most once), with one way to make it.
export function solveBoard(numbers: number[]): Map<number, Made> {
    const n = numbers.length;
    const made: Map<number, Made>[] = Array.from({ length: 1 << n }, () => new Map());
    numbers.forEach((x, i) => made[1 << i].set(x, x));
    for (let mask = 1; mask < 1 << n; mask++) {
        if ((mask & (mask - 1)) === 0) continue; // one number: already there
        const out = made[mask];
        // every way to split the numbers in two (each split once)
        for (let a = (mask - 1) & mask; a > 0; a = (a - 1) & mask) {
            const b = mask ^ a;
            if (a < b) continue;
            made[a].forEach((ma, va) =>
                made[b].forEach((mb, vb) => {
                    const [hi, mhi, lo, mlo] = va >= vb ? [va, ma, vb, mb] : [vb, mb, va, ma];
                    const add = (v: number | null, m: Made) => {
                        if (v !== null && v <= CRUNCH_MAX_VALUE && !out.has(v)) out.set(v, m);
                    };
                    add(hi + lo, [mhi, "+", mlo]);
                    add(applyOp(hi, "−", lo), [mhi, "−", mlo]);
                    // multiplying or dividing by one gets nowhere new
                    if (lo !== 1) {
                        add(hi * lo, [mhi, "×", mlo]);
                        add(applyOp(hi, "÷", lo), [mhi, "÷", mlo]);
                    }
                })
            );
        }
    }
    const all = new Map<number, Made>();
    // fewer numbers used first, so the way shown is the simplest found
    const masks = Array.from({ length: (1 << n) - 1 }, (_, i) => i + 1).sort((x, y) => bits(x) - bits(y));
    masks.forEach((mask) => made[mask].forEach((m, v) => !all.has(v) && all.set(v, m)));
    return all;
}

function bits(x: number): number {
    let c = 0;
    for (; x; x &= x - 1) c++;
    return c;
}

export interface CrunchRound {
    numbers: number[]; // two big, then four small
    target: number;
    way: string; // one way to make the target exactly
    // the distinct distances from the target the board can get to, closest first (0: the target itself)
    reachable: number[];
}

// The targets come from the comp's seed, the same for everyone. Every target can be made exactly.
export function crunchRounds(rand: Rand): CrunchRound[] {
    return Array.from({ length: CRUNCH_ROUNDS }, () => {
        const big = sample(rand, CRUNCH_BIG, 2);
        // four small ones, 1 to 9, no more than two of any
        const small: number[] = [];
        while (small.length < 4) {
            const x = 1 + Math.floor(rand() * 9);
            if (small.filter((y) => y === x).length < 2) small.push(x);
        }
        const numbers = [...big, ...small];
        const solved = solveBoard(numbers);
        const targets = Array.from(solved.keys())
            .filter((v) => v >= 101 && v <= 999)
            .sort((a, b) => a - b);
        // (any six numbers make plenty of three-digit numbers: 100 + 9 alone, or 25 × 4)
        const target = targets.length > 0 ? targets[Math.floor(rand() * targets.length)] : numbers[0] * numbers[2] + numbers[3];
        const way = solved.has(target) ? showMade(solved.get(target)!) : `${numbers[0]} × ${numbers[2]} + ${numbers[3]}`;
        const reachable = Array.from(new Set(Array.from(solved.keys()).map((v) => Math.abs(v - target)))).sort((a, b) => a - b);
        return { numbers, target, way, reachable };
    });
}

// Solving is the slow part (a fraction of a second): the bots of one comp share it.
const solvedRounds = new Map<number, CrunchRound[]>();
function roundsFor(seed: number): CrunchRound[] {
    if (!solvedRounds.has(seed)) {
        if (solvedRounds.size > 8) solvedRounds.clear();
        solvedRounds.set(seed, crunchRounds(seededRand(seed)));
    }
    return solvedRounds.get(seed)!;
}

// The score: the total distance from the targets, then the time taken (tenths of a second) to break a tie.
export function crunchScore(distance: number, seconds: number): number {
    return -(distance * 10000 + Math.min(9999, Math.round(seconds * 10)));
}
export function crunchDistance(score: number): number {
    return Math.floor(-score / 10000);
}
function formatCrunch(score: number): string {
    const distance = crunchDistance(score);
    const seconds = ((-score % 10000) / 10).toFixed(1);
    return distance === 0 ? `every target hit (${seconds}s)` : `${distance} off in total (${seconds}s)`;
}

// The closest any of these gets to the target.
export function closest(values: number[], target: number): number {
    return values.reduce((best, v) => (Math.abs(v - target) < Math.abs(best - target) ? v : best), values[0]);
}

interface Tile {
    id: number;
    value: number;
    made?: string; // how it was made ("50 + 4"), for a made one
}

type CrunchPhase = "play" | "between" | "done";

function NumberCrunch(props: CompProps) {
    const [rounds] = React.useState(() => crunchRounds(props.rand));
    const { report, finish } = props;
    const start = (r: number): Tile[] => rounds[r].numbers.map((value, id) => ({ id, value }));
    const s = React.useRef({ round: 0, phase: "play" as CrunchPhase, phaseAt: performance.now(), distances: [] as number[], seconds: 0, nextId: 6 });
    const [tiles, setTiles] = React.useState<Tile[]>(() => start(0));
    const [undo, setUndo] = React.useState<Tile[][]>([]);
    const [first, setFirst] = React.useState<number | null>(null); // a tile's id
    const [op, setOp] = React.useState<Op | null>(null);
    const [notice, setNotice] = React.useState("");
    const [, redraw] = React.useState(0);
    const tilesRef = React.useRef(tiles);
    tilesRef.current = tiles;

    // what counts if time runs out: the targets done, the closest you've got on this one, and the closest number
    // on the board for the ones to come, all at full time
    const scoreNow = (current: number[]) => {
        const st = s.current;
        const done = st.distances.reduce((a, b) => a + b, 0);
        const later = rounds.slice(st.round + 1).reduce((sum, r) => sum + Math.abs(closest(r.numbers, r.target) - r.target), 0);
        const here = st.round < rounds.length ? Math.abs(closest(current, rounds[st.round].target) - rounds[st.round].target) : 0;
        return crunchScore(done + here + later, st.seconds + (rounds.length - st.round) * CRUNCH_SECONDS);
    };

    React.useEffect(() => {
        report(scoreNow(rounds[0].numbers));
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // `values`: the board right now (just changed: before it's on screen)
    const lockIn = (values: number[] = tilesRef.current.map((t) => t.value)) => {
        const st = s.current;
        if (st.phase !== "play") return;
        const r = rounds[st.round];
        st.distances.push(Math.abs(closest(values, r.target) - r.target));
        st.seconds += Math.min(CRUNCH_SECONDS, (performance.now() - st.phaseAt) / 1000);
        st.round++;
        st.phase = st.round < rounds.length ? "between" : "done";
        st.phaseAt = performance.now();
        const score = crunchScore(
            st.distances.reduce((a, b) => a + b, 0) +
                rounds.slice(st.round).reduce((sum, x) => sum + Math.abs(closest(x.numbers, x.target) - x.target), 0),
            st.seconds + (rounds.length - st.round) * CRUNCH_SECONDS
        );
        if (st.phase === "done") finish(score);
        else report(score);
        setFirst(null);
        setOp(null);
        setNotice("");
        redraw((n) => n + 1);
    };

    useAnimationFrame(() => {
        const st = s.current;
        if (st.phase === "done") return false;
        const since = (performance.now() - st.phaseAt) / 1000;
        if (st.phase === "play" && since >= CRUNCH_SECONDS) lockIn();
        else if (st.phase === "between" && since >= CRUNCH_BETWEEN) {
            st.phase = "play";
            st.phaseAt = performance.now();
            setTiles(start(st.round));
            setUndo([]);
        }
        redraw((n) => n + 1);
    });

    const tapTile = (t: Tile) => {
        if (s.current.phase !== "play") return;
        setNotice("");
        if (first === null || op === null) {
            setFirst(first === t.id ? null : t.id);
            return;
        }
        if (t.id === first) {
            setFirst(null);
            setOp(null);
            return;
        }
        const a = tiles.find((x) => x.id === first)!;
        const value = applyOp(a.value, op, t.value);
        if (value === null) {
            setNotice(op === "−" ? "Every answer has to be above zero." : "That doesn't divide into a whole number.");
            return;
        }
        const made: Tile = { id: s.current.nextId++, value, made: `${a.value} ${op} ${t.value}` };
        const next = [...tiles.filter((x) => x.id !== a.id && x.id !== t.id), made];
        setUndo([...undo, tiles]);
        setTiles(next);
        setFirst(made.id);
        setOp(null);
        report(scoreNow(next.map((x) => x.value)));
        if (value === rounds[s.current.round].target) lockIn(next.map((x) => x.value));
    };

    const back = () => {
        if (undo.length === 0) return;
        setTiles(undo[undo.length - 1]);
        setUndo(undo.slice(0, -1));
        setFirst(null);
        setOp(null);
    };

    const st = s.current;
    const r = rounds[Math.min(st.round, rounds.length - 1)];
    const shown = st.phase === "between" ? rounds[st.round - 1] : r;
    const left = Math.max(0, Math.ceil(CRUNCH_SECONDS - (performance.now() - st.phaseAt) / 1000));
    const best = closest(
        tiles.map((t) => t.value),
        r.target
    );
    const total = st.distances.reduce((a, b) => a + b, 0);
    const lastOff = st.distances[st.distances.length - 1];
    return (
        <div style={{ textAlign: "center" }}>
            <Title>
                {st.phase === "done"
                    ? total === 0
                        ? "Every target hit!"
                        : `${total} off in total`
                    : `Target ${Math.min(st.round + 1, rounds.length)} of ${rounds.length}`}
            </Title>
            <div className="bbb-crunch-target" style={{ fontSize: "3rem", fontWeight: 800, letterSpacing: 2, margin: "6px 0" }}>
                {shown.target}
            </div>
            {st.phase === "between" && (
                <div>
                    <Subtle>{lastOff === 0 ? "🎯 Spot on!" : `${lastOff} away.`} One way to get there:</Subtle>
                    <div style={{ fontSize: "1.3rem", fontWeight: 700, margin: "8px 0" }}>{shown.way}</div>
                </div>
            )}
            {st.phase === "play" && (
                <>
                    <Subtle>
                        ⏱️ {left}s · closest so far: <b>{best}</b> ({Math.abs(best - r.target) === 0 ? "spot on" : `${Math.abs(best - r.target)} away`})
                    </Subtle>
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8, margin: "14px auto", maxWidth: 420 }}>
                        {tiles.map((t) => (
                            <button
                                type="button"
                                key={t.id}
                                title={t.made}
                                className={`button is-medium ${first === t.id ? "is-info" : t.made ? "is-warning is-light" : "is-light"}`}
                                style={{ minWidth: 64, fontWeight: 800, touchAction: "manipulation" }}
                                onClick={() => tapTile(t)}
                            >
                                {t.value}
                            </button>
                        ))}
                    </div>
                    <div style={{ display: "flex", justifyContent: "center", gap: 8 }}>
                        {OPS.map((o) => (
                            <button
                                type="button"
                                key={o}
                                aria-label={o}
                                className={`button is-medium ${op === o ? "is-info" : ""}`}
                                style={{ minWidth: 52, fontWeight: 800, touchAction: "manipulation" }}
                                disabled={first === null}
                                onClick={() => setOp(op === o ? null : o)}
                            >
                                {o}
                            </button>
                        ))}
                    </div>
                    <Subtle>{notice || (first === null ? "Pick a number." : op === null ? "Now + − × or ÷." : "Now the second number.")}</Subtle>
                    <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 10 }}>
                        <button type="button" className="button is-small is-light" disabled={undo.length === 0} onClick={back}>
                            ↩️ Undo
                        </button>
                        <button type="button" className="button is-small is-success" onClick={() => lockIn()}>
                            ✅ Lock in {best}
                        </button>
                    </div>
                </>
            )}
        </div>
    );
}

// A bot finds the target, or something near it: the better the bot, the closer and quicker.
function simulateNumberCrunch(ctx: SimContext, skill: number, noise: Rand): SimResult {
    let distance = 0;
    let seconds = 0;
    roundsFor(ctx.seed).forEach((r) => {
        const miss = Math.floor(Math.abs(gaussian(noise)) * (1 - skill) * 4 + (noise() < 0.08 * (1 - skill) ? 4 : 0));
        const off = r.reachable[Math.min(miss, r.reachable.length - 1)];
        distance += off;
        seconds += off === 0 ? Math.min(CRUNCH_SECONDS, Math.max(4, 8 + 30 * (1 - skill) * (0.5 + noise()) + 3 * gaussian(noise))) : CRUNCH_SECONDS;
    });
    return { score: crunchScore(distance, seconds) };
}

export const NumberCrunchComp: CompDefinition = {
    id: "number-crunch",
    name: "Number Crunch",
    emoji: "🔢",
    kind: "skill",
    rules: `Two big numbers, four small ones and a three-digit target. Tap a number, then + − × or ÷, then another: the two become their answer, which you can use again. Each number once, and every answer must be a whole number above zero. Get as close to the target as you can in ${CRUNCH_SECONDS} seconds, or lock in early; hit it exactly and you're through. ${CRUNCH_ROUNDS} targets. The lowest total distance wins, and the quickest breaks a tie.`,
    maxSeconds: Math.ceil(CRUNCH_ROUNDS * (CRUNCH_SECONDS + CRUNCH_BETWEEN)) + 10,
    Component: NumberCrunch,
    simulate: simulateNumberCrunch,
    botScore: (p) => crunchScore(Math.round(CRUNCH_ROUNDS * 1.6 * (1 - p)), CRUNCH_ROUNDS * Math.min(CRUNCH_SECONDS, 12 + 33 * (1 - p))),
    format: formatCrunch,
};
