import React from "react";
import { Houseguest } from "../../model";
import { Panel, Subtle, Title } from "../ui/common";
import { sample, seededRand, shuffled } from "./random";

// Memory Duel: Concentration, head to head. Two houseguests share one board of face-down cards and take turns
// turning them over, one card at a time, two per turn. A pair is theirs, and they go again; a miss and the cards
// turn back, and it's the other one's turn. Whoever has more pairs once the board is clear wins the duel.
// The winner stays on to face the next challenger; the loser is out. The last one standing wins.

export const MEMORY_DUEL_ID = "memory-duel";
export const DUEL_PAIRS = 8; // 16 cards: 4 rows of 4. A tie: a new deck, and they go again

export const MEMORY_DUEL_RULES =
    "🃏 Memory Duel! Everyone faces off one on one, at Concentration. Take turns turning over cards, one at a time, two a turn: " +
    `find a pair and it's yours, and you go again. Miss, and they turn back over. Most of the ${DUEL_PAIRS} pairs wins the duel (a tie: a new deck, and you go again). ` +
    "The winner stays on to face the next challenger; the loser is out. Watch your rival's cards too: the last one standing wins.";

const FACES = ["🍕", "🎸", "👑", "🔑", "🐍", "💎", "🎲", "🧸", "🍩", "🚀", "🌵", "🎩", "🦩", "🍉"];

// A duel's board, face down: the same for everyone, from the duel's seed.
export function duelDeck(seed: number): string[] {
    const rand = seededRand(seed);
    const faces = sample(rand, FACES, DUEL_PAIRS);
    return shuffled(rand, [...faces, ...faces]);
}

// One turn: the cards turned over (two, or one if the duel ended), and who turned them.
export interface DuelTurn {
    by: number;
    cards: number[];
}

export type Matched = { [card: number]: number }; // card -> who found the pair

const mix = (...ns: number[]) =>
    ns.reduce((h, n) => (Math.imul(h ^ n, 0x5bd1e995) + 0x9e3779b9) >>> 0, 0x12345);

// How likely a bot is to still recall a card it saw turned over `age` flips ago: a sharp bot (skill 1) keeps most of
// the board in its head, a weak one (skill 0) only the last few cards.
export function recall(skill: number, age: number): number {
    return (0.5 + 0.45 * skill) * Math.pow(0.85 + 0.12 * skill, age);
}

// The card a bot turns over next. A bot plays like a person: it only knows what was turned over in front of it,
// and its memory of each card it saw is imperfect. Every sighting gets a fixed "how long it sticks" draw from the
// bot's own seed (the same for the whole duel, so a replay picks the same cards); it remembers the card while that
// draw is under recall(skill, age), and once it has forgotten, it stays forgotten (until it sees the card again).
// It also only half-remembers which spots were already tried, so a forgetful bot turns over cards again.
// `seed`: this bot's seed for the whole duel; each flip's choice among equally good cards mixes in the flip number.
export function botFlip(
    deck: string[],
    matched: Matched,
    seen: number[],
    open: number | null,
    skill: number,
    seed: number,
): number {
    const known = new Map<number, string>();
    const tried = new Set<number>(); // spots it remembers were turned over, whatever they showed
    seen.forEach((card, k) => {
        if (matched[card] !== undefined || card === open) return;
        const age = seen.length - 1 - k;
        const sticks = seededRand(mix(seed, card, k))();
        const memory = recall(skill, age);
        if (sticks < memory) known.set(card, deck[card]);
        if (sticks < Math.sqrt(memory)) tried.add(card);
    });
    const hidden = deck.map((_, i) => i).filter((i) => matched[i] === undefined && i !== open);
    const unseen = hidden.filter((i) => !tried.has(i) && !known.has(i));
    const rand = seededRand(mix(seed, seen.length, 77));
    const anyOf = (list: number[]) => list[Math.floor(rand() * list.length)];
    const entries = Array.from(known.entries());
    if (open === null) {
        // a pair it remembers: take it
        const pair = entries.find(([card, face]) =>
            entries.some(([other, f]) => other !== card && f === face),
        );
        return pair ? pair[0] : anyOf(unseen.length ? unseen : hidden);
    }
    // the second card: the first one's twin, if it remembers where that is
    const twin = entries.find(([card, face]) => card !== open && face === deck[open]);
    if (twin) return twin[0];
    // otherwise a card it doesn't think it has tried (no point turning over a card it knows doesn't match)
    const notKnown = hidden.filter((i) => !known.has(i));
    return anyOf(unseen.length ? unseen : notKnown.length ? notKnown : hidden);
}

// The replay: the first card of a turn on its own for a moment, then the second beside it a little longer.
const FIRST_CARD_MS = 900;
const SECOND_CARD_MS = 1300;

// The board: whose turn it is, the score, and the cards. `recent`: the turns since this player last looked,
// replayed a card at a time (each turned over in turn, face up for a moment) before anyone can turn a card over.
export function MemoryDuelBoard(props: {
    title: string;
    players: Houseguest[]; // the two in this duel
    actorId: number; // whose turn it is
    deck: string[];
    matched: Matched;
    open: number[]; // turned over this turn, so far
    scores: { [id: number]: number };
    recent: DuelTurn[];
    note?: string; // e.g. "Duel 2 of 5"
    watching?: boolean; // online: someone else's turn
    onFlip?: (card: number) => void;
    onDone?: () => void; // the duel is over
    tied?: boolean; // the duel ended in a tie: they go again
}) {
    const { deck, open, recent, players } = props;
    // the replay, a card at a time: each turn's first card, then both. The player's own turns (they've just
    // turned those cards over themselves) only show both, so nothing seems to go back.
    const me = props.watching ? null : props.actorId;
    const plan = React.useMemo(
        () =>
            recent.flatMap((t, i) =>
                t.by === me || t.cards.length < 2
                    ? [{ i, up: t.cards.length }]
                    : [
                          { i, up: 1 },
                          { i, up: 2 },
                      ],
            ),
        [recent, me],
    );
    // a new board (the next card, someone else's turns): the replay starts over, and a card can be turned again.
    // Kept by what's on it, so the same board sent again (online) doesn't restart the replay
    const sig = JSON.stringify([recent, open, props.actorId, props.matched, !!props.onDone]);
    const [at, setAt] = React.useState({ sig, step: 0, sent: false });
    const cur = at.sig === sig ? at : { sig, step: 0, sent: false };
    const { step, sent } = cur;
    const setStep = (n: number) => setAt({ ...cur, step: n });
    const setSent = (v: boolean) => setAt({ ...cur, sent: v });
    const steps = plan.length;
    React.useEffect(() => {
        if (step >= steps) return;
        const t = setTimeout(
            () => setAt((x) => (x.sig === sig ? { ...x, step: x.step + 1 } : { sig, step: 1, sent: false })),
            plan[step].up === 1 ? FIRST_CARD_MS : SECOND_CARD_MS,
        );
        return () => clearTimeout(t);
    }, [step, steps, sig, plan]);
    const replay = step < steps ? plan[step].i : recent.length;
    const replaying = step < steps ? recent[replay] : null;
    // the cards of the turn being replayed that are face up so far
    const upNow = replaying ? replaying.cards.slice(0, plan[step].up) : [];
    const pairUp = !!replaying && upNow.length === 2 && isPair(deck, replaying);
    // during the replay: the board as it was then (pairs found later aren't shown yet)
    const later = new Set(recent.slice(replay).flatMap((t) => (isPair(deck, t) ? t.cards : [])));
    const matched: Matched = {};
    Object.keys(props.matched).forEach((c) => {
        if (!replaying || !later.has(+c) || (pairUp && replaying.cards.includes(+c)))
            matched[+c] = props.matched[+c];
    });
    const scores: { [id: number]: number } = { ...props.scores };
    if (replaying)
        recent
            .slice(pairUp ? replay + 1 : replay)
            .forEach((t) => isPair(deck, t) && (scores[t.by] = (scores[t.by] || 0) - 1));
    const shown = new Set(replaying ? upNow : open);
    const byId = (id: number) => players.find((p) => p.id === id)!;
    const actor = byId(props.actorId);
    const over = !!props.onDone;
    const canFlip = !props.watching && !replaying && !sent && !!props.onFlip;
    const flip = (i: number) => {
        if (!canFlip || matched[i] !== undefined || open.includes(i)) return;
        setSent(true);
        props.onFlip!(i);
    };
    // the duel's over: the one it's handed to won it (the most pairs); a tie, and they go again
    const winner = over && !props.tied ? actor : null;
    let status: string;
    if (replaying)
        status = `${byId(replaying.by).name} turned over ${upNow.map((c) => deck[c]).join(" and ")}${
            upNow.length < 2
                ? replaying.cards.length < 2
                    ? "."
                    : "…"
                : isPair(deck, replaying)
                  ? ": a pair!"
                  : ": no match."
        }`;
    else if (over && props.tied)
        status = `It's a tie, ${DUEL_PAIRS / 2} pairs each! A new deck: you go again.`;
    else if (winner) {
        const got = props.scores[winner.id] || 0;
        status = `${winner.name} wins the duel, ${got} pairs to ${DUEL_PAIRS - got}!`;
    } else if (canFlip)
        status =
            open.length === 0
                ? `${actor.name}, your turn: turn over a card.`
                : `${actor.name}, turn over one more. Where's the other ${deck[open[0]]}?`;
    else status = `${actor.name}'s turn…`;
    const turnId = replaying ? replaying.by : over ? -1 : props.actorId;
    return (
        <Panel>
            <div className="bbb-comp-header">
                <div className="bbb-comp-emoji">🃏</div>
                <Title>Memory Duel</Title>
                <Subtle>
                    {props.title}
                    {props.note ? ` · ${props.note}` : ""}
                </Subtle>
            </div>
            <div className="bbb-duel-score">
                {players.map((p, k) => (
                    <div
                        key={p.id}
                        className={
                            `bbb-duel-player is-p${k}` +
                            (p.id === turnId ? " is-turn" : "") +
                            (winner && winner.id === p.id ? " is-winner" : "")
                        }
                    >
                        <img src={p.imageURL} alt="" />
                        <b>{p.name}</b>
                        <span className="bbb-duel-pairs">{scores[p.id] || 0}</span>
                    </div>
                ))}
            </div>
            <p className="bbb-duel-status" aria-live="polite">
                {status}
            </p>
            <div className="bbb-duel-cards">
                {deck.map((face, i) => {
                    const owner = matched[i];
                    const up = owner !== undefined || shown.has(i);
                    const side = owner !== undefined ? players.findIndex((p) => p.id === owner) : -1;
                    return (
                        <button
                            type="button"
                            key={i}
                            aria-label={up ? face : `Card ${i + 1}`}
                            className={
                                "bbb-duel-card" +
                                (up ? " is-up" : "") +
                                (owner !== undefined && !shown.has(i) ? ` is-matched is-p${side}` : "") +
                                (shown.has(i) ? " is-open" : "")
                            }
                            disabled={!canFlip || up}
                            onClick={() => flip(i)}
                        >
                            <span>{up ? face : ""}</span>
                        </button>
                    );
                })}
            </div>
            <div className="bbb-duel-actions">
                {replaying && (
                    <button type="button" className="button is-small is-light" onClick={() => setStep(steps)}>
                        Skip ahead
                    </button>
                )}
                {over && !replaying && (
                    <button type="button" className="button is-primary" onClick={props.onDone}>
                        Continue
                    </button>
                )}
            </div>
        </Panel>
    );
}

function isPair(deck: string[], turn: DuelTurn): boolean {
    return turn.cards.length === 2 && deck[turn.cards[0]] === deck[turn.cards[1]];
}
