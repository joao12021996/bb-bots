import React from "react";
import { Houseguest } from "../../model";
import { pressable, Subtle, Title } from "../ui/common";
import { CompDefinition, CompProps, SimContext, SimResult } from "./compTypes";
import { StageScores, useAnimationFrame, useBehind } from "./compUi";
import { clamp, gaussian, Rand, sample, seededRand, shuffled } from "./random";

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
// Tap along with a beat. Each new tempo pulses for a few beats, then goes quiet: keep the beat going yourself.
// The closer each tap to the beat, the more it scores.

const RHYTHM_SEGMENTS = 4;
const RHYTHM_BEATS = 8; // a segment
const RHYTHM_SHOWN = 3; // beats that pulse at the start of each segment
const RHYTHM_LEAD = 1.5; // seconds before the first beat
const RHYTHM_WINDOW = 0.25; // seconds either side of a beat that a tap counts for it

// Beat times (seconds from the start), from the comp's seed: the same tempos for everyone.
export function rhythmBeats(rand: Rand): { times: number[]; shown: boolean[] } {
    const times: number[] = [];
    const shown: boolean[] = [];
    let t = RHYTHM_LEAD;
    for (let seg = 0; seg < RHYTHM_SEGMENTS; seg++) {
        const gap = 0.42 + rand() * 0.33; // 80 to 140 beats a minute
        for (let b = 0; b < RHYTHM_BEATS; b++) {
            times.push(Math.round(t * 1000) / 1000);
            shown.push(b < RHYTHM_SHOWN);
            t += gap;
        }
        t += 0.6; // a breath between tempos
    }
    return { times, shown };
}

// A tap this far off the beat scores this much (out of 100).
export function beatPoints(offSeconds: number): number {
    return Math.max(0, Math.round(100 - Math.abs(offSeconds) * 400));
}

// The score: the average of every beat (missed ones score nothing), less a little for each stray tap.
function rhythmScore(points: number[], strays: number, beats: number): number {
    return Math.max(0, Math.round(points.reduce((sum, p) => sum + p, 0) / beats - 2 * strays));
}

function RhythmTap(props: CompProps) {
    const [beats] = React.useState(() => rhythmBeats(props.rand));
    const state = React.useRef({ start: 0, points: [] as number[], strays: 0, done: false });
    const [view, setView] = React.useState({ t: 0, pulse: false, flash: "" as string, score: 0 });
    const { report, finish } = props;
    const end = beats.times[beats.times.length - 1] + 0.6;

    React.useEffect(() => {
        state.current.start = performance.now();
        state.current.points = beats.times.map(() => -1);
    }, [beats]);

    const now = () => (performance.now() - state.current.start) / 1000;
    const scoreNow = () => rhythmScore(state.current.points.map((p) => Math.max(0, p)), state.current.strays, beats.times.length);

    const tap = React.useCallback(() => {
        const s = state.current;
        if (s.done) return;
        const t = now();
        let best = -1;
        beats.times.forEach((bt, i) => {
            if (s.points[i] < 0 && Math.abs(bt - t) <= RHYTHM_WINDOW && (best < 0 || Math.abs(bt - t) < Math.abs(beats.times[best] - t))) best = i;
        });
        if (best < 0) {
            s.strays++;
            setView((v) => ({ ...v, flash: "off" }));
        } else {
            s.points[best] = beatPoints(t - beats.times[best]);
            setView((v) => ({ ...v, flash: s.points[best] >= 80 ? "great" : s.points[best] >= 40 ? "ok" : "late" }));
        }
        report(scoreNow());
    }, [beats, report]); // eslint-disable-line react-hooks/exhaustive-deps

    useAnimationFrame(() => {
        const s = state.current;
        if (s.done) return false;
        const t = now();
        if (t >= end) {
            s.done = true;
            const score = scoreNow();
            setView((v) => ({ ...v, score, pulse: false }));
            finish(score);
            return false;
        }
        const i = beats.times.findIndex((bt) => Math.abs(bt - t) < 0.09);
        setView((v) => ({ ...v, t, pulse: i >= 0 && beats.shown[i], score: scoreNow() }));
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

    const quiet = !view.pulse && view.t > RHYTHM_LEAD && view.t < end;
    return (
        <div style={{ textAlign: "center" }}>
            <Title>{view.score}% on the beat</Title>
            <Subtle>{view.t < RHYTHM_LEAD ? "Get ready…" : quiet ? "Keep the beat going…" : "Tap with the pulse!"}</Subtle>
            <div
                // the keyboard is handled for the whole page (space or Enter), so not here too: that would tap twice
                role="button"
                tabIndex={0}
                aria-label="Tap the drum"
                onPointerDown={(e) => {
                    e.preventDefault();
                    tap();
                }}
                style={{
                    width: 170,
                    height: 170,
                    margin: "16px auto",
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "2.4rem",
                    cursor: "pointer",
                    userSelect: "none",
                    touchAction: "manipulation",
                    transform: view.pulse ? "scale(1.12)" : "scale(1)",
                    transition: "transform 80ms",
                    background: view.pulse ? "rgba(124, 58, 237, 0.85)" : "rgba(124, 58, 237, 0.25)",
                    border: "3px solid rgba(124, 58, 237, 0.9)",
                }}
            >
                {view.flash === "great" ? "🎯" : view.flash === "ok" ? "👍" : view.flash === "late" ? "😬" : view.flash === "off" ? "❌" : "🥁"}
            </div>
            <Subtle>Tap the drum (or press space) on every beat, even when it stops pulsing.</Subtle>
        </div>
    );
}

function simulateRhythmTap(ctx: SimContext, skill: number, noise: Rand): SimResult {
    const { times, shown } = rhythmBeats(seededRand(ctx.seed));
    // with the pulse, everyone's close; without it, the weaker players drift
    const points = times.map((_, i) => {
        const spread = shown[i] ? 0.03 + 0.05 * (1 - skill) : 0.04 + 0.16 * (1 - skill);
        const missed = noise() < 0.15 * (1 - skill);
        return missed ? 0 : beatPoints(spread * gaussian(noise));
    });
    const strays = Math.round(3 * (1 - skill) * noise());
    return { score: rhythmScore(points, strays, times.length) };
}

export const RhythmTapComp: CompDefinition = {
    id: "rhythm-tap",
    name: "Rhythm Tap",
    emoji: "🥁",
    kind: "reflex",
    rules: `Tap along with the beat. Each new tempo pulses for ${RHYTHM_SHOWN} beats, then goes quiet: keep it going yourself. The closer each tap is to the beat, the more it scores; stray taps cost a little. ${RHYTHM_SEGMENTS} tempos.`,
    maxSeconds: Math.ceil(RHYTHM_LEAD + RHYTHM_SEGMENTS * (RHYTHM_BEATS * 0.75 + 0.6)) + 5,
    Component: RhythmTap,
    simulate: simulateRhythmTap,
    botScore: (p) => Math.round(35 + 55 * p),
    format: (s) => `${s}% on the beat`,
};
