import React from "react";
import { rng } from "../../utils";
import { BigButton, Subtle, Title } from "../ui/common";
import { BotPlay, CompDefinition, CompProps, SimContext, SimResult } from "./compTypes";
import { hedged, HumanRounds, leaderOf, Outcomes, StandingsPlay } from "./standings";
import { AnswerReveal, bestOf, Reveal, revealRows, rightSoFar, sumSoFar } from "./compUi";
import { chance, gaussian, Rand, randInt, seededRand } from "./random";

// Luck comps: like the classic "open the box" luck comps, skill only matters a little.

function botRand() {
    return Math.abs(rng().randomFloat());
}

// ---------------- Higher or Lower ----------------
// Playing cards, ace low and king high. They're drawn as real cards (rank in the corners, suit in the middle) so
// it's clear a K beats a 9.

const RANK = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUITS = ["♠", "♥", "♦", "♣"];
// The suit doesn't matter; it's picked from the card's place in the deck, so the same rank twice still looks like
// two different cards.
const suitOf = (value: number, index: number) => SUITS[(value * 3 + index * 5) % 4];
const cardName = (value: number, index: number) => `${RANK[value - 1]}${suitOf(value, index)}`;

function PlayingCard({ value, index }: { value: number; index: number }) {
    const suit = suitOf(value, index);
    const color = suit === "♥" || suit === "♦" ? "#c62828" : "#111";
    const rank = RANK[value - 1];
    const corner = (flip: boolean): React.CSSProperties => ({
        position: "absolute",
        ...(flip ? { bottom: 8, right: 10, transform: "rotate(180deg)" } : { top: 8, left: 10 }),
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        lineHeight: 1,
        fontSize: "1.3rem",
        fontWeight: 800,
    });
    return (
        <div
            aria-label={`${rank}${suit}`}
            style={{
                position: "relative",
                width: 130,
                height: 182,
                margin: "12px auto",
                borderRadius: 12,
                background: "white",
                color,
                border: "1px solid #ccc",
                boxShadow: "0 8px 20px rgba(0,0,0,0.5)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: "Georgia, 'Times New Roman', serif",
            }}
        >
            {[false, true].map((flip) => (
                <div key={String(flip)} style={corner(flip)}>
                    <span>{rank}</span>
                    <span>{suit}</span>
                </div>
            ))}
            <div style={{ fontSize: "3.2rem", fontWeight: 800, lineHeight: 1 }}>{rank}</div>
            <div style={{ fontSize: "2.4rem", lineHeight: 1 }}>{suit}</div>
        </div>
    );
}

const HL_GUESSES = 10;

function HigherOrLower(props: CompProps) {
    const [deck] = React.useState(() => Array.from({ length: HL_GUESSES + 1 }, () => randInt(props.rand, 1, 13)));
    const [i, setI] = React.useState(0);
    const [correct, setCorrect] = React.useState(0);
    const [reveal, setReveal] = React.useState<Reveal | null>(null); // the next card, and everyone's call

    const guess = (higher: boolean) => {
        const cur = deck[i];
        const next = deck[i + 1];
        const right = next === cur || (higher ? next > cur : next < cur);
        const c = correct + (right ? 1 : 0);
        setCorrect(c);
        if (props.recordAnswer) props.recordAnswer(i, right, higher ? 1 : 0);
        props.report(c);
        if (props.pauseClock) props.pauseClock(true);
        const call = (up: boolean) => (up ? "⬆️ Higher" : "⬇️ Lower");
        setReveal({
            index: i,
            verdict: right ? "✅ Right!" : "❌ Wrong!",
            correctText: (
                <>
                    <b>{cardName(next, i + 1)}</b> (after {cardName(cur, i)}){next === cur ? ", a tie: everyone's right" : ""}
                </>
            ),
            answerLabel: "The next card",
            rows: revealRows(props, i, { correct: right, answer: call(higher) }, (ok, pick) =>
                pick === undefined ? (ok ? "right" : "wrong") : call(Number(pick) === 1)
            ),
        });
    };
    const nextCard = () => {
        if (props.pauseClock) props.pauseClock(false);
        setReveal(null);
        if (i + 1 >= HL_GUESSES) props.finish(correct);
        else setI(i + 1);
    };
    return (
        <div>
            <Title>
                Card {Math.min(i + 1, HL_GUESSES)} of {HL_GUESSES}, {correct} right
            </Title>
            <PlayingCard value={deck[reveal ? i + 1 : i]} index={reveal ? i + 1 : i} />
            {reveal ? (
                <AnswerReveal reveal={reveal} last={i + 1 >= HL_GUESSES} onNext={nextCard} nextLabel="Next card" />
            ) : (
                <div>
                    <Subtle>Will the next card be higher or lower? Ace is low, king is high. (A tie counts as right.)</Subtle>
                    <BigButton kind="success" onClick={() => guess(true)}>
                        ⬆️ Higher
                    </BigButton>
                    <BigButton kind="danger" onClick={() => guess(false)}>
                        ⬇️ Lower
                    </BigButton>
                </div>
            )}
        </div>
    );
}

function simulateHigherOrLower(ctx: SimContext, skill: number, noise: Rand): SimResult {
    // the exact same cards; better bots play the odds more consistently
    const rand = seededRand(ctx.seed);
    const deck = Array.from({ length: HL_GUESSES + 1 }, () => randInt(rand, 1, 13));
    const answers: boolean[] = [];
    const picks: number[] = []; // 1: higher, 0: lower
    for (let i = 0; i < HL_GUESSES; i++) {
        const playOdds = chance(noise, 0.65 + 0.35 * skill);
        const higher = playOdds ? deck[i] <= 7 : noise() < 0.5;
        const next = deck[i + 1];
        answers.push(next === deck[i] || (higher ? next > deck[i] : next < deck[i]));
        picks.push(higher ? 1 : 0);
    }
    return { score: answers.filter(Boolean).length, answers, picks };
}

export const HigherOrLowerComp: CompDefinition = {
    id: "higher-or-lower",
    name: "Higher or Lower",
    emoji: "🃏",
    kind: "luck",
    rules: `A playing card is face up (ace low, king high). Guess whether the next card is higher or lower. ${HL_GUESSES} guesses; most right wins. Mostly luck, but play the odds!`,
    maxSeconds: 90,
    Component: HigherOrLower,
    simulate: simulateHigherOrLower,
    botScore: () => {
        // bots play the odds; the cards decide
        let cur = Math.floor(botRand() * 13) + 1;
        let right = 0;
        for (let k = 0; k < HL_GUESSES; k++) {
            const next = Math.floor(botRand() * 13) + 1;
            const higher = cur <= 7;
            if (next === cur || (higher ? next > cur : next < cur)) right++;
            cur = next;
        }
        return right;
    },
    format: (s) => `${s} right`,
    progress: (r, n) => rightSoFar(r, n),
    exactProgress: true,
};

// ---------------- Bank or Bust ----------------

const BANK_ROUNDS = 5;

function BankOrBust(props: CompProps) {
    const [round, setRound] = React.useState(0);
    const [pot, setPot] = React.useState(0);
    const [total, setTotal] = React.useState(0);
    const [last, setLast] = React.useState<number | null>(null);
    const [between, setBetween] = React.useState<"bust" | "banked" | null>(null); // the scores after a round
    const [reveal, setReveal] = React.useState<Reveal | null>(null);

    // the round's over: what everyone banked
    const endRound = (newTotal: number, got: number) => {
        if (props.recordAnswer) props.recordAnswer(round, got > 0, got);
        props.report(newTotal);
        if (props.pauseClock) props.pauseClock(true);
        const said = (n: number) => (n > 0 ? `banked ${n}` : "bust!");
        const rows = revealRows(props, round, { correct: got > 0, answer: said(got) }, (_ok, pick) => said(Number(pick) || 0));
        setReveal({
            index: round,
            verdict: got > 0 ? `💰 You banked ${got}` : "💥 BUST!",
            correctText: rows.some((r) => r.correct)
                ? bestOf(rows, (r) => (r.answer ? parseInt(r.answer.replace(/\D+/g, ""), 10) || 0 : undefined), String)
                : "nobody, everyone went bust",
            answerLabel: "Most banked this round",
            rows,
        });
        return false;
    };
    const nextRound = () => {
        if (props.pauseClock) props.pauseClock(false);
        if (round + 1 >= BANK_ROUNDS) {
            props.finish(total);
            return;
        }
        setBetween(null);
        setLast(null);
        setRound(round + 1);
        setPot(0);
    };
    const roll = () => {
        const die = bankRoll(props.rand, pot === 0);
        setLast(die);
        if (die === 1) {
            setPot(0);
            if (!endRound(total, 0)) setBetween("bust");
            return;
        }
        setPot(pot + die);
    };
    return (
        <div>
            <Title>
                Round {round + 1} of {BANK_ROUNDS}, banked {total}
            </Title>
            <div style={{ fontSize: "4rem", margin: "8px 0" }}>{last === null ? "🎲" : ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"][last - 1]}</div>
            {between && reveal ? (
                <div>
                    {between === "bust" && <Subtle>You rolled a 1 and lost this round's pot.</Subtle>}
                    <AnswerReveal reveal={reveal} last={round + 1 >= BANK_ROUNDS} onNext={nextRound} nextLabel="Next round" />
                </div>
            ) : (
                <div>
                    <p style={{ fontSize: "1.3rem" }}>
                        Pot: <b>{pot}</b>
                    </p>
                    <BigButton kind="info" onClick={roll}>
                        🎲 Roll
                    </BigButton>
                    <BigButton
                        kind="success"
                        disabled={pot === 0}
                        onClick={() => {
                            const t = total + pot;
                            setTotal(t);
                            if (!endRound(t, pot)) setBetween("banked");
                        }}
                    >
                        💰 Bank {pot}
                    </BigButton>
                </div>
            )}
        </div>
    );
}

// One roll of the die. The first roll of a round is never a 1: you can't bust before you've had a go.
export function bankRoll(rand: Rand, first: boolean): number {
    return first ? randInt(rand, 2, 6) : randInt(rand, 1, 6);
}

// Where a bot usually banks. A roll after the first busts one time in six and loses the pot in hand; the other five
// it adds 4 on average. So a roll is worth it while pot / 6 < 4 x 5/6, that is, below a pot of 20, and banking at
// 20 or 21 scores the most (9.77 a round). A perfect bot banks at 20; a really bad one gets scared and banks at 12.
export function bankAt(skill: number, noise: Rand): number {
    return Math.round(Math.max(10, Math.min(22, 12 + 8 * skill + 2 * (1 - skill) * gaussian(noise))));
}

// What banking at 20 scores a round, on average: what a player is assumed to score (bots can't see them).
const BANK_PAR = 9.77;

// What a round scores banking at `at`: the first roll is safe, then every roll is a 1 (bust) one time in six.
function bankOutcomes(at: number): Outcomes {
    const out = new Map<number, number>();
    const live: number[] = [];
    for (let d = 2; d <= 6; d++) live[d] = (live[d] || 0) + 1 / 5;
    for (let pot = 2; pot < live.length; pot++) {
        const p = live[pot] || 0;
        if (p === 0) continue;
        if (pot >= at) {
            out.set(pot, (out.get(pot) || 0) + p);
            continue;
        }
        out.set(0, (out.get(0) || 0) + p / 6);
        for (let d = 2; d <= 6; d++) live[pot + d] = (live[pot + d] || 0) + p / 6;
    }
    return Array.from(out.entries());
}

const BANK_STANDINGS = new StandingsPlay(
    Array.from({ length: 60 }, (_, i) => i + 1),
    bankOutcomes,
    20,
    150
);

// This round's mark. In the last two rounds a bot plays the standings: the mark that gives it the best chance of
// finishing ahead of the leader. Behind, it rolls on for what it needs; well ahead, it banks straight after the
// first (safe) roll.
export function bankMark(usual: number, skill: number, round: number, mine: number, leader: number | undefined): number {
    return hedged(usual, BANK_STANDINGS.best(round, BANK_ROUNDS, mine, leader), skill);
}

// The pot a bot banks in a round, rolling from `dice`: it always takes the first (safe) roll, then rolls on while
// the pot in hand is below its mark.
export function botRound(dice: Rand, at: number): number {
    let pot = 0;
    for (let first = true; first || pot < at; first = false) {
        const die = bankRoll(dice, first);
        if (die === 1) return 0;
        pot += die;
    }
    return pot;
}

// All the bots play together, round by round, each seeing the scores so far. Everyone rolls the same dice in the
// same order as the players.
function playBankOrBust(ctx: SimContext, bots: BotPlay[], humans: HumanRounds): { [id: number]: SimResult } {
    const totals: { [id: number]: number } = {};
    const picks: { [id: number]: number[] } = {};
    const dice: { [id: number]: Rand } = {};
    const usual: { [id: number]: number } = {};
    bots.forEach((b) => {
        totals[b.id] = 0;
        picks[b.id] = [];
        dice[b.id] = seededRand(ctx.seed);
        usual[b.id] = bankAt(b.skill, b.noise);
    });
    for (let round = 0; round < BANK_ROUNDS; round++) {
        const before = { ...totals };
        bots.forEach((b) => {
            const at = bankMark(usual[b.id], b.skill, round, before[b.id], leaderOf(round, before, b.id, humans, BANK_PAR));
            const pot = botRound(dice[b.id], at);
            picks[b.id].push(pot);
            totals[b.id] += pot;
        });
    }
    const out: { [id: number]: SimResult } = {};
    bots.forEach((b) => (out[b.id] = { score: totals[b.id], answers: picks[b.id].map((p) => p > 0), picks: picks[b.id] }));
    return out;
}

// One bot on its own (a player's stand-in): everyone else counts as a player, at par.
function simulateBankOrBust(ctx: SimContext, skill: number, noise: Rand): SimResult {
    const id = ctx.playerId ?? -1;
    const others: HumanRounds = {};
    ctx.participants.filter((hg) => hg.id !== id).forEach((hg) => (others[hg.id] = []));
    return playBankOrBust(ctx, [{ id, skill, noise }], others)[id];
}

export const BankOrBustComp: CompDefinition = {
    id: "bank-or-bust",
    name: "Bank or Bust",
    emoji: "🎲",
    kind: "luck",
    rules: `${BANK_ROUNDS} rounds. Roll the die to add to your pot, but rolling a 1 busts and you lose that round's pot (never on the first roll of a round). Bank whenever you want. Highest total wins.`,
    maxSeconds: 120,
    Component: BankOrBust,
    simulate: simulateBankOrBust,
    simulateAll: playBankOrBust,
    botScore: (p) => {
        // better bots know when to stop (around 20)
        const at = bankAt(p, botRand);
        let total = 0;
        for (let r = 0; r < BANK_ROUNDS; r++) total += botRound(botRand, at);
        return total;
    },
    format: (s) => `${s} banked`,
    progress: (r, n) => sumSoFar(r, n),
};
