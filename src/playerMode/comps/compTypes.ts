import React from "react";
import { CompStat, GameState, Houseguest } from "../../model";
import { WeekRecord } from "../history";
import { Rand } from "./random";
import { CheatReason } from "../anticheat";
import { HumanRounds } from "./standings";

// Another competitor's final score: bots' simulated results, plus players who already took their turn.
// Comps use these to show live standings (who's still on the wall, quiz scoreboards).
export interface Opponent {
    hg: Houseguest;
    score: number;
    answers?: boolean[]; // question comps: right/wrong for each question, in order
    picks?: (number | string)[]; // question comps: what they answered (a number, or a label), when it matters
    live?: { done: boolean }; // online: another player, playing at the same time (not done: their score so far)
}

// Everything a bot needs to play the exact same comp instance the players get.
export interface SimContext {
    seed: number; // the comp's seed: seededRand(seed) recreates the players' exact layout/questions
    gameState: GameState;
    history: WeekRecord[];
    participants: Houseguest[];
    playerId?: number; // whose turn this is (a comp where each houseguest gets their own luck, like Lucky Dice)
    level?: number; // sudden death: where the tie stands (see SuddenDeath.level)
}

// A bot in a comp: who, how well it plays (0 to 1), and its own randomness.
export interface BotPlay {
    id: number;
    skill: number;
    noise: Rand;
}

export interface SimResult {
    score: number;
    answers?: boolean[];
    picks?: (number | string)[];
}

// Deals on the wall, in an endurance HoH comp: "drop and you're safe this week".
export interface EnduranceDeals {
    offerFrom: number[]; // bots who will offer the player safety for dropping, once it's down to the two of them
    // the player asks a bot still on the wall to drop for safety: true if the bot takes the deal (and drops)
    askBot: (botId: number, seconds: number) => boolean | Promise<boolean>; // online: the answer comes back from the host
    // the player takes a bot's offer (and drops)
    accept: (botId: number) => void;
}

export interface CompProps {
    participants: Houseguest[]; // everyone competing, including the human(s)
    human: Houseguest; // the player currently playing
    gameState: GameState;
    history: WeekRecord[];
    // Seeded randomness: use this instead of Math.random so every player gets the same comp.
    rand: Rand;
    opponents: Opponent[];
    // Report the player's score so far. If time runs out, the last reported score is used.
    report: (score: number) => void;
    // Call when the player finishes early.
    finish: (score: number) => void;
    // Question comps: stop (true) or restart (false) the comp's time limit, for the pause after each answer.
    pauseClock?: (paused: boolean) => void;
    // Question comps: record the player's answer to question `index`, so players after them can see it.
    // `correct` left out: a round with no right or wrong (Lucky Dice), where only the pick counts
    recordAnswer?: (index: number, correct: boolean | undefined, pick?: number | string) => void;
    deals?: EnduranceDeals; // endurance HoH comps only
    suddenDeath?: SuddenDeath; // a round of sudden death, not the comp itself
}

// What's recorded of someone's rounds: right or wrong, and what they answered (or scored) each round.
export interface RoundData {
    answers?: boolean[];
    picks?: (number | string)[];
}

// Sudden death (a tie for first in a comp played in rounds): one more round each, scored with `progress`. A
// player who doesn't get through the round at all scores this, below anything a round can score.
export const SUDDEN_DEATH_WORST = -1e9;

export interface SuddenDeath {
    round: number; // 1, 2, ...
    rounds: number; // as many as the comp itself had: after that, the tiebreaker
    // a secret Head of Household week: who else is in it stays a secret (the round is played against everyone who
    // played the comp, as far as the screen shows)
    secret?: boolean;
    // where the tie stands: the score the tied finished on, then each round's best score. A comp can carry on from
    // it (Word Scramble: the next word's length)
    level?: number;
}

// Played in rounds: everyone's score is shown between them. A comp played in one go shows nobody's score
// until everyone is done.
export function isStaged(comp: CompDefinition): boolean {
    return !!comp.progress || !!comp.staged;
}

export type CompKind = "endurance" | "skill" | "memory" | "quiz" | "luck" | "reflex";

// The skill a kind of comp calls for: endurance and reflexes are Physical, memory and the quizzes about the
// season are Memory, puzzles and estimating ("skill") are Brains. Luck comps call for none.
export const KIND_STAT: { [k in CompKind]: CompStat | null } = {
    endurance: "physical",
    reflex: "physical",
    memory: "memory",
    quiz: "memory",
    skill: "brains",
    luck: null,
};
export function compStat(comp: { kind: CompKind }): CompStat | null {
    return KIND_STAT[comp.kind];
}

export interface CompDefinition {
    id: string;
    name: string;
    emoji: string;
    kind: CompKind;
    rules: string;
    maxSeconds: number; // hard cap enforced by the CompRunner (always <= 900)
    hideTimer?: boolean; // for comps about judging time: don't show the countdown
    finaleOnly?: boolean; // reserved for the final HoH
    tiebreakOnly?: boolean; // not a weekly comp: Hide the Veto, which breaks ties now
    needsColour?: boolean; // played by colour: never picked while a Have-Not (who sees in greyscale) is competing
    // played by knowing the other players' faces: only picked when most of those competing are players, not bots
    needsHumans?: boolean;
    // each houseguest gets their own luck (their own dice), not the same layout as everyone else
    ownLuck?: boolean;
    Component: React.ComponentType<CompProps>;
    // A bot plays the same instance the players got (same questions, dice, maze...). `skill` is the bot's
    // performance percentile from the skill the comp calls for (0 = worst, 1 = best); `noise` is the bot's own seeded randomness.
    // Scores are always "higher is better".
    simulate: (ctx: SimContext, skill: number, noise: Rand) => SimResult;
    // Comps where bots play the standings (the dice comps): all the bots play alongside the players, round by round,
    // each seeing everyone's scores so far. `humans`: each player's round scores, as far as they're known (a round
    // not played yet counts as par). The bots' rounds are worked out again as the players' come in.
    simulateAll?: (ctx: SimContext, bots: BotPlay[], humans: HumanRounds) => { [id: number]: SimResult };
    // A rough score for a given percentile, without playing; used as a fallback (e.g. time ran out with no score).
    botScore: (percentile: number, ctx: { gameState: GameState; history: WeekRecord[] }) => number;
    format: (score: number) => string;
    // Comps played in rounds (or questions): anyone's score after their first `rounds` rounds, worked out from
    // their answers and picks (players' and bots' alike). Shown between rounds; see StageScores.
    progress?: (r: RoundData, rounds: number, ctx: SimContext) => number;
    // sudden death: how many rounds before the tiebreaker (default: as many as the comp itself had), and what the
    // round is, in place of the usual words. A comp with suddenText carries on from where the tie stands: its
    // rounds are told the level (SuddenDeath.level, SimContext.level)
    suddenRounds?: number;
    suddenText?: (sd: SuddenDeath) => string;
    staged?: boolean; // played in rounds, with the scores between them worked out another way (knockouts)
    // Once everyone's done: the final scores, worked out from everyone's together (a comp where how you do
    // depends on how the others do, like Guess the Number's knockout). Everyone missing keeps their score.
    settle?: (results: { id: number; score: number }[]) => { [id: number]: number };
    available?: (gameState: GameState, history: WeekRecord[]) => boolean;
    // Catching cheaters (see anticheat): `progress` after every round recorded is exactly the final score, so a
    // score handed in above it is made up.
    exactProgress?: boolean;
    // Rounds no human could have played (like reacting faster than anyone can, every time).
    cheatCheck?: (r: RoundData) => CheatReason | null;
}
