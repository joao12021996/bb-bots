import React from "react";
import { Houseguest } from "../../model";
import { pressable, Subtle, Title } from "../ui/common";
import { CompDefinition, CompProps, SimContext, SimResult } from "./compTypes";
import { StageScores, useAnimationFrame, useBehind } from "./compUi";
import { clamp, gaussian, Rand, sample, seededRand, shuffled } from "./random";
import { play } from "../../sound/sound";

// ---------------- Who's Missing? ----------------
// A line-up of houseguests' faces flashes up; then one of them is gone. Who's missing? The line-ups get longer,
// with the same time to study each.

export const MISSING_ROUNDS = 8;
export const MISSING_LOOK_MS = 5000; // how long each line-up is up

export interface MissingRound {
    lineup: number[]; // houseguest ids, in the order shown
    missing: number; // one of them
    options: number[]; // the missing one and three who weren't in the line-up, shuffled
    lookMs: number;
}

// The rounds come from the comp's seed in order, so round N is the same for everyone (bots included).
export function missingRounds(rand: Rand, houseguests: { id: number }[]): MissingRound[] {
    const ids = houseguests.map((hg) => hg.id);
    return Array.from({ length: MISSING_ROUNDS }, (_, round) => {
        const size = Math.min(4 + Math.floor(round / 2), 9, ids.length - 3);
        const lineup = sample(rand, ids, size);
        const missing = lineup[Math.floor(rand() * lineup.length)];
        const decoys = sample(rand, ids.filter((id) => !lineup.includes(id)), 3);
        return { lineup, missing, options: shuffled(rand, [missing, ...decoys]), lookMs: MISSING_LOOK_MS }; // the same time to study every line-up
    });
}

function Face(props: { hg?: Houseguest; size: number }) {
    if (!props.hg) return null;
    return (
        <div style={{ width: props.size + 16, textAlign: "center" }}>
            <img src={props.hg.imageURL} alt="" style={{ width: props.size, height: props.size, borderRadius: "50%" }} />
            <div style={{ fontSize: "0.75rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{props.hg.name}</div>
        </div>
    );
}

function WhosMissing(props: CompProps) {
    const hgs = props.gameState.houseguests;
    const [rounds] = React.useState(() => missingRounds(props.rand, hgs));
    const [round, setRound] = React.useState(0);
    const [phase, setPhase] = React.useState<"look" | "pick" | "after">("look");
    const [score, setScore] = React.useState(0);
    const [last, setLast] = React.useState<boolean | null>(null);
    const byId = (id: number) => hgs.find((hg) => hg.id === id);
    const r = rounds[round];
    const { finish, report, recordAnswer, pauseClock } = props;
    // online: the next line-up waits until the other players have answered this one (the clock stops meanwhile)
    const { names: behind, canSkip } = useBehind(round + 1);
    const holding = phase === "after" && round + 1 < MISSING_ROUNDS && behind.length > 0 && !canSkip;
    React.useEffect(() => {
        if (pauseClock) pauseClock(holding);
    }, [holding, pauseClock]);

    React.useEffect(() => {
        if (phase !== "look" || !r) return;
        const timer = setTimeout(() => setPhase("pick"), r.lookMs);
        return () => clearTimeout(timer);
    }, [phase, round, r]);

    React.useEffect(() => {
        if (phase !== "after" || holding) return;
        const timer = setTimeout(() => {
            if (round + 1 >= MISSING_ROUNDS) return;
            setRound(round + 1);
            setPhase("look");
            setLast(null);
        }, 1200);
        return () => clearTimeout(timer);
    }, [phase, round, holding]);

    const pick = (id: number) => {
        if (phase !== "pick") return;
        const right = id === r.missing;
        const s = score + (right ? 1 : 0);
        setScore(s);
        setLast(right);
        setPhase("after");
        if (recordAnswer) recordAnswer(round, right, id);
        report(s);
        if (round + 1 >= MISSING_ROUNDS) finish(s);
    };

    if (!r) return null;
    const left = r.lineup.filter((id) => id !== r.missing);
    return (
        <div style={{ textAlign: "center" }}>
            <Title>
                Round {round + 1} of {MISSING_ROUNDS} · {score} right
            </Title>
            {phase === "look" ? (
                <>
                    <Subtle>Remember who's here…</Subtle>
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 6, margin: "10px 0" }}>
                        {r.lineup.map((id) => (
                            <Face key={id} hg={byId(id)} size={56} />
                        ))}
                    </div>
                </>
            ) : (
                <>
                    <Subtle>{phase === "after" ? (last ? "✅ Right!" : `❌ It was ${byId(r.missing)?.name}.`) : "Someone's gone. Who's missing?"}</Subtle>
                    {holding && <Subtle>⏳ Waiting for {behind.join(", ")} to finish the round…</Subtle>}
                    {phase === "after" && <StageScores done={round + 1} />}
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 6, margin: "10px 0", opacity: 0.75 }}>
                        {shuffled(seededRand(round + 1), left).map((id) => (
                            <Face key={id} hg={byId(id)} size={40} />
                        ))}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
                        {r.options.map((id) => (
                            <div
                                key={id}
                                className="button is-light"
                                style={{ height: "auto", padding: 6, opacity: phase === "after" && id !== r.missing ? 0.4 : 1 }}
                                onClick={() => pick(id)}
                                {...pressable(() => pick(id), byId(id)?.name || "")}
                            >
                                <Face hg={byId(id)} size={56} />
                            </div>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}

function simulateWhosMissing(ctx: SimContext, skill: number, noise: Rand): SimResult {
    const rounds = missingRounds(seededRand(ctx.seed), ctx.gameState.houseguests);
    const answers = rounds.map((r, i) => noise() < clamp(0.3 + 0.65 * skill - 0.035 * i - 0.02 * (r.lineup.length - 4) + 0.08 * gaussian(noise), 0.1, 0.97));
    const picks = rounds.map((r, i) => (answers[i] ? r.missing : r.options.find((id) => id !== r.missing)!));
    return { score: answers.filter(Boolean).length, answers, picks };
}

export const WhosMissingComp: CompDefinition = {
    id: "whos-missing",
    name: "Who's Missing?",
    emoji: "🫥",
    kind: "memory",
    rules: `A line-up of houseguests flashes up, then one of them is gone. Who's missing? ${MISSING_ROUNDS} rounds; the line-ups get longer, with the same few seconds to study each one. Most right wins.`,
    maxSeconds: MISSING_ROUNDS * 12 + 10,
    Component: WhosMissing,
    simulate: simulateWhosMissing,
    botScore: (p) => Math.round(MISSING_ROUNDS * (0.3 + 0.6 * p)),
    format: (s) => `${s}/${MISSING_ROUNDS} right`,
    progress: (r, n) => (r.answers || []).slice(0, n).filter(Boolean).length,
    exactProgress: true,
    available: (gs) => gs.houseguests.length >= 8,
};

// ---------------- Rhythm Tap ----------------
// One drum plays a rhythm; a second later, tap it back on the other drum. The first tap starts your clock, and
// every tap restarts it: each gap between your taps is compared with the same gap in the rhythm, and what you're
// off by is added up. Being off at one tap costs you that gap only, not the rest. The lowest total wins.

export const RHYTHM_LENGTHS = [4, 5, 6, 7]; // beats in each round's rhythm
const RHYTHM_LEAD = 0.8; // seconds before the rhythm's first beat
const RHYTHM_PAUSE = 1; // seconds after the rhythm's last beat before it's your turn
export const RHYTHM_MISS = 1; // a gap never tapped costs this many seconds; no gap costs more
const RHYTHM_FIRST_WAIT = 5; // seconds to make your first tap
const RHYTHM_BETWEEN = 1.8; // seconds showing how you did, between rounds

// Each round's rhythm, as the gaps (seconds) between its beats, from the comp's seed: the same for everyone.
// The gaps are half, one or one and a half of a base beat, never all the same.
export function rhythmPatterns(rand: Rand): number[][] {
    return RHYTHM_LENGTHS.map((beats) => {
        const base = 0.5 + rand() * 0.2;
        const steps = Array.from({ length: beats - 1 }, () => [0.5, 1, 1, 1.5][Math.floor(rand() * 4)]);
        if (steps.every((x) => x === steps[0])) steps[Math.floor(rand() * steps.length)] = steps[0] === 1 ? 0.5 : 1;
        return steps.map((x) => Math.round(base * x * 1000) / 1000);
    });
}

// How far off (seconds) taps at these times are from a rhythm with these gaps: each gap between two taps against
// the rhythm's, capped at RHYTHM_MISS, and every gap not tapped (yet) at RHYTHM_MISS. Taps past the last beat don't count.
export function rhythmOff(gaps: number[], taps: number[]): number {
    return gaps.reduce((sum, gap, i) => sum + (i + 1 < taps.length ? Math.min(RHYTHM_MISS, Math.abs(taps[i + 1] - taps[i] - gap)) : RHYTHM_MISS), 0);
}

const rhythmScore = (offSeconds: number) => -Math.round(offSeconds * 1000); // milliseconds off, higher is better
const missedRounds = (rounds: number[][]) => rounds.reduce((sum, gaps) => sum + gaps.length * RHYTHM_MISS, 0);
const formatOff = (seconds: number) => `${seconds.toFixed(2)}s`;

type RhythmPhase = "listen" | "tap" | "between" | "done";

function Drum(props: { emoji: string; label: string; lit: boolean; active: boolean; beats: number; done: number; onTap?: () => void }) {
    const { emoji, label, lit, active, beats, done, onTap } = props;
    return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
            <div
                // the keyboard is handled for the whole page (space or Enter), so not here too: that would tap twice
                role={onTap ? "button" : undefined}
                tabIndex={onTap ? 0 : undefined}
                aria-label={onTap ? "Tap the drum" : undefined}
                onPointerDown={
                    onTap &&
                    ((e) => {
                        e.preventDefault();
                        onTap();
                    })
                }
                style={{
                    width: 130,
                    height: 130,
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "2.2rem",
                    cursor: onTap ? "pointer" : "default",
                    userSelect: "none",
                    touchAction: "manipulation",
                    transform: lit ? "scale(1.12)" : "scale(1)",
                    transition: "transform 80ms, opacity 200ms",
                    opacity: active ? 1 : 0.45,
                    background: lit ? "rgba(124, 58, 237, 0.85)" : "rgba(124, 58, 237, 0.25)",
                    border: "3px solid rgba(124, 58, 237, 0.9)",
                }}
            >
                {emoji}
            </div>
            <div style={{ display: "flex", gap: 5 }}>
                {Array.from({ length: beats }, (_, i) => (
                    <span key={i} style={{ width: 9, height: 9, borderRadius: "50%", background: i < done ? "rgba(124, 58, 237, 0.9)" : "rgba(124, 58, 237, 0.2)" }} />
                ))}
            </div>
            <Subtle>{label}</Subtle>
        </div>
    );
}

function RhythmTap(props: CompProps) {
    const [rounds] = React.useState(() => rhythmPatterns(props.rand));
    const state = React.useRef({ phase: "listen" as RhythmPhase, phaseAt: performance.now(), played: 0, taps: [] as number[], offs: [] as number[], followAt: -1, tapAt: -1 });
    const [, redraw] = React.useState(0);
    const { report, finish } = props;

    // Off so far, counting every gap not tapped yet (this round's and the rounds to come) as missed: what counts if time runs out.
    const offNow = () => {
        const s = state.current;
        const done = s.offs.reduce((a, b) => a + b, 0);
        if (s.offs.length >= rounds.length) return done;
        return done + rhythmOff(rounds[s.offs.length], s.taps) + missedRounds(rounds.slice(s.offs.length + 1));
    };

    // what counts until the first tap: every gap missed (once, at the start: later reports must never be overwritten)
    React.useEffect(() => {
        report(rhythmScore(missedRounds(rounds)));
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const endRound = () => {
        const s = state.current;
        s.offs.push(rhythmOff(rounds[s.offs.length], s.taps));
        s.taps = [];
        s.phase = s.offs.length < rounds.length ? "between" : "done";
        s.phaseAt = performance.now();
        const score = rhythmScore(offNow());
        if (s.phase === "done") finish(score);
        else report(score);
    };

    const tap = React.useCallback(() => {
        const s = state.current;
        if (s.phase !== "tap") return; // before your turn: nothing happens
        const t = performance.now();
        play("tap");
        s.tapAt = t;
        s.taps.push(t / 1000);
        if (s.taps.length > rounds[s.offs.length].length) endRound();
        else report(rhythmScore(offNow()));
        redraw((n) => n + 1);
    }, [rounds, report]); // eslint-disable-line react-hooks/exhaustive-deps

    useAnimationFrame(() => {
        const s = state.current;
        if (s.phase === "done") return false;
        const t = performance.now();
        const since = (t - s.phaseAt) / 1000;
        const gaps = rounds[s.offs.length];
        if (s.phase === "listen") {
            let beat = RHYTHM_LEAD + gaps.slice(0, s.played).reduce((a, b) => a + b, 0);
            while (s.played <= gaps.length && since >= beat) {
                play("drum");
                s.followAt = t;
                beat += gaps[s.played] ?? 0;
                s.played++;
            }
            const last = RHYTHM_LEAD + gaps.reduce((a, b) => a + b, 0);
            if (s.played > gaps.length && since >= last + RHYTHM_PAUSE) {
                s.phase = "tap";
                s.phaseAt = t;
            }
        } else if (s.phase === "tap") {
            const lastTap = s.taps[s.taps.length - 1];
            if (lastTap === undefined ? since > RHYTHM_FIRST_WAIT : t / 1000 - lastTap > gaps[s.taps.length - 1] + RHYTHM_MISS) endRound();
        } else if (since >= RHYTHM_BETWEEN) {
            s.phase = "listen";
            s.phaseAt = t;
            s.played = 0;
        }
        redraw((n) => n + 1);
    });

    React.useEffect(() => {
        const down = (e: KeyboardEvent) => {
            if (e.key !== " " && e.key !== "Enter") return;
            e.preventDefault();
            tap();
        };
        window.addEventListener("keydown", down);
        return () => window.removeEventListener("keydown", down);
    }, [tap]);

    const s = state.current;
    const now = performance.now();
    const round = Math.min(s.offs.length, rounds.length - 1);
    const beats = rounds[round].length + 1;
    const total = s.offs.reduce((a, b) => a + b, 0);
    const lastOff = s.offs[s.offs.length - 1] ?? 0;
    const hint =
        s.phase === "done"
            ? `Off the beat by ${formatOff(total)} in total`
            : s.phase === "between"
            ? `Off by ${formatOff(lastOff)} that round`
            : s.phase === "tap"
            ? s.taps.length === 0
                ? "Your turn: tap it back!"
                : "Keep going…"
            : s.played > rounds[round].length
            ? "Get ready…"
            : "Listen…";
    return (
        <div style={{ textAlign: "center" }}>
            <Title>{s.phase === "done" ? `${formatOff(total)} off the beat` : `Rhythm ${round + 1} of ${rounds.length}`}</Title>
            <Subtle>{hint}</Subtle>
            <div style={{ display: "flex", justifyContent: "center", gap: 32, margin: "16px auto", flexWrap: "wrap" }}>
                <Drum emoji="🥁" label="Listen" lit={now - s.followAt < 120} active={s.phase === "listen"} beats={beats} done={s.phase === "listen" ? s.played : beats} />
                <Drum
                    emoji="👆"
                    label="Tap it back"
                    lit={now - s.tapAt < 120}
                    active={s.phase === "tap"}
                    beats={beats}
                    done={s.phase === "tap" ? s.taps.length : s.phase === "listen" ? 0 : beats}
                    onTap={tap}
                />
            </div>
            <Subtle>Tap the right drum (or press space). Only the gaps between your taps count, not when you start.</Subtle>
        </div>
    );
}

function simulateRhythmTap(ctx: SimContext, skill: number, noise: Rand): SimResult {
    const rounds = rhythmPatterns(seededRand(ctx.seed));
    // each gap off by a bit, more for weaker players and longer gaps; now and then a beat forgotten
    let off = 0;
    rounds.forEach((gaps) =>
        gaps.forEach((gap) => {
            const missed = noise() < 0.03 * (1 - skill);
            off += missed ? RHYTHM_MISS : Math.min(RHYTHM_MISS, Math.abs(gaussian(noise) * (0.04 + 0.12 * (1 - skill)) * (0.6 + gap)));
        }),
    );
    return { score: rhythmScore(off) };
}

const RHYTHM_GAPS = RHYTHM_LENGTHS.reduce((sum, beats) => sum + beats - 1, 0);

export const RhythmTapComp: CompDefinition = {
    id: "rhythm-tap",
    name: "Rhythm Tap",
    emoji: "🥁",
    kind: "reflex",
    rules: `Listen to the drum play a rhythm, then tap it back on your drum. Your first tap starts the clock, and every gap between your taps is compared with the rhythm's: what you're off by is added up. Start whenever you like; a gap you never tap costs ${RHYTHM_MISS} second. ${RHYTHM_LENGTHS.length} rhythms, each longer than the last. The lowest total wins.`,
    // the slowest a round can take: listening, then the longest wait for the first tap and every gap tapped as late as can be
    maxSeconds:
        Math.ceil(
            RHYTHM_LENGTHS.length * (RHYTHM_LEAD + RHYTHM_PAUSE + RHYTHM_FIRST_WAIT + RHYTHM_BETWEEN) + RHYTHM_GAPS * (0.7 * 1.5 * 2 + RHYTHM_MISS),
        ) + 5,
    Component: RhythmTap,
    simulate: simulateRhythmTap,
    botScore: (p) => rhythmScore(RHYTHM_GAPS * (0.045 + 0.12 * (1 - p))),
    format: (s) => `${formatOff(-s / 1000)} off the beat`,
};
