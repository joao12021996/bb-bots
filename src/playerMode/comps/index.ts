import { GameState } from "../../model";
import { rng } from "../../utils";
import { WeekRecord } from "../history";
import { CatchTheKeysComp, SteadyHandComp, TowerStackComp } from "./actionComps";
import { BeforeOrAfterComp } from "./beforeOrAfter";
import { CompDefinition, CompKind } from "./compTypes";
import { FaceOffComp } from "./faceOff";
import { HoldTheWallComp } from "./holdTheWall";
import { FactOrFictionComp, ZoomInComp } from "./houseComps";
import { BankOrBustComp, HigherOrLowerComp } from "./luckComps";
import { ConcentrationComp, CountEmComp, DigitSpanComp, FindTheKeyComp, SimonSaysComp } from "./memoryComps";
import { MemoryWallComp } from "./memoryWall";
import { GuessTheNumberComp } from "./guessTheNumber";
import { MathRushComp, MazeRunnerComp, OddOneOutComp } from "./puzzleComps";
import { ScrambleComp } from "./wordScramble";
import { RankEmComp } from "./rankEm";
import { NumberCrunchComp } from "./numberCrunch";
import { BullseyeComp, ColorClashComp, NumberGridComp, ReactionLightsComp, WhackComp } from "./reflexComps";
import { SlidePuzzleComp } from "./slidePuzzle";
import { PackingDayComp } from "./packingDay";
import { StopTheClockComp } from "./stopTheClock";
import { WINE_CELLAR_ID, WineCellarComp } from "./wineCellar";
import { BalanceBeamComp, BuzzerBashComp, WhoSaidItComp } from "./newComps";
import { RhythmTapComp, WhosMissingComp } from "./freshComps";
import { BBComicsComp, DaysQuizComp, FaceMorphComp, HideAndGoVetoComp, OtevComp, OverOrUnderComp } from "./iconicComps";
import { HotHandsComp, LuckyDiceComp, MysteryDoorsComp, RollCallComp } from "./moreComps";

export const ALL_COMPS: CompDefinition[] = [
    // originals
    MemoryWallComp,
    StopTheClockComp,
    FaceOffComp,
    RankEmComp,
    SlidePuzzleComp,
    HoldTheWallComp,
    BeforeOrAfterComp,
    // reflex
    WhackComp,
    ReactionLightsComp,
    ColorClashComp,
    NumberGridComp,
    BullseyeComp,
    // memory
    SimonSaysComp,
    ConcentrationComp,
    DigitSpanComp,
    CountEmComp,
    FindTheKeyComp,
    // puzzles
    ScrambleComp,
    OddOneOutComp,
    MazeRunnerComp,
    MathRushComp,
    NumberCrunchComp,
    GuessTheNumberComp,
    WineCellarComp,
    // action
    SteadyHandComp,
    CatchTheKeysComp,
    TowerStackComp,
    BalanceBeamComp,
    PackingDayComp,
    RhythmTapComp,
    WhosMissingComp,
    // luck
    HigherOrLowerComp,
    BankOrBustComp,
    BuzzerBashComp,
    MysteryDoorsComp,
    LuckyDiceComp,
    // endurance
    RollCallComp,
    HotHandsComp,
    // house knowledge
    ZoomInComp,
    FactOrFictionComp,
    WhoSaidItComp,
    // iconic formats
    OtevComp,
    HideAndGoVetoComp,
    BBComicsComp,
    OverOrUnderComp,
    DaysQuizComp,
    FaceMorphComp,
];

export function compById(id: string): CompDefinition {
    // older saves called the bottle-testing puzzle "tainted-wine" (now the name of the real two-glass game)
    if (id === "tainted-wine") id = WINE_CELLAR_ID;
    const comp = ALL_COMPS.find((c) => c.id === id);
    if (!comp) throw new Error(`Unknown competition ${id}`);
    return comp;
}

export const WEEKLY_COMPS = ALL_COMPS.filter((c) => !c.finaleOnly && !c.tiebreakOnly);

// Picks a comp for a weekly HoH or veto. Never repeats a comp within a season while unplayed ones remain;
// only a season longer than the comp library (more than ~13 weeks) falls back to the least recently played.
// Who's competing rules some comps out. `noColour`: a Have-Not is competing, so nothing played by colour.
// `mostlyHuman`: most of those competing are players, not bots, so comps about knowing each other's faces can come up.
export interface CompLimits {
    noColour?: boolean;
    mostlyHuman?: boolean;
}

const fitsLimits = (c: CompDefinition, limits: CompLimits) => !(limits.noColour && c.needsColour) && !(c.needsHumans && !limits.mostlyHuman);

// Hold the Wall is the season's big endurance HoH, around halfway (see wallWeek), and the first part of the final
// HoH: never drawn at random.
export function pickWeeklyComp(gameState: GameState, history: WeekRecord[], used: string[], kinds?: CompKind[], limits: CompLimits = {}): CompDefinition {
    const fits = WEEKLY_COMPS.filter((c) => c !== HoldTheWallComp && (!c.available || c.available(gameState, history)) && fitsLimits(c, limits));
    // the house rules can leave some kinds of comp out (if that leaves nothing, anything goes)
    const allowed = kinds ? fits.filter((c) => kinds.includes(c.kind)) : fits;
    const available = allowed.length > 0 ? allowed : fits;
    const unused = available.filter((c) => !used.includes(c.id));
    if (unused.length > 0) return unused[rng().randomInt(0, unused.length - 1)];
    // everything has been played: take the one played longest ago
    return available.reduce((best, c) => (used.lastIndexOf(c.id) < used.lastIndexOf(best.id) ? c : best));
}

// The week of the season's Hold the Wall HoH: halfway through, give or take a week (from the season's seed), and
// never the first week or the last two (the final HoH has its own wall).
export function wallWeek(totalWeeks: number, seed: number): number {
    const middle = Math.round(totalWeeks / 2) + ((Math.abs(seed) % 3) - 1);
    return Math.max(2, Math.min(totalWeeks - 2, middle));
}

// The three-part final HoH: endurance (Hold the Wall), then an unplayed skill comp, then a quiz about the season.
export function finaleComps(gameState: GameState, history: WeekRecord[], used: string[]): [CompDefinition, CompDefinition, CompDefinition] {
    const skills = WEEKLY_COMPS.filter((c) => (c.kind === "skill" || c.kind === "memory") && !c.available);
    const unusedSkills = skills.filter((c) => !used.includes(c.id));
    const pool = unusedSkills.length > 0 ? unusedSkills : skills;
    const skill = pool[rng().randomInt(0, pool.length - 1)];
    const quiz = BeforeOrAfterComp.available!(gameState, history) ? BeforeOrAfterComp : MemoryWallComp;
    return [HoldTheWallComp, skill, quiz];
}

// The Block Breaker is a quick one: under a minute or so of play, simple rules, no long puzzles or quizzes.
export const QUICK_COMPS: CompDefinition[] = [
    SteadyHandComp,
    CatchTheKeysComp,
    FaceOffComp,
    WhackComp,
    ReactionLightsComp,
    ColorClashComp,
    BullseyeComp,
    OddOneOutComp,
    MathRushComp,
    HigherOrLowerComp,
    StopTheClockComp,
    ZoomInComp,
    MysteryDoorsComp,
    LuckyDiceComp,
];

// Picks the Block Breaker: a quick one, not played yet this season if possible.
export function pickQuickComp(gameState: GameState, history: WeekRecord[], used: string[], kinds?: CompKind[], limits: CompLimits = {}): CompDefinition {
    const fits = QUICK_COMPS.filter((c) => (!c.available || c.available(gameState, history)) && fitsLimits(c, limits));
    const allowed = kinds ? fits.filter((c) => kinds.includes(c.kind)) : fits;
    const available = allowed.length > 0 ? allowed : fits;
    const unused = available.filter((c) => !used.includes(c.id));
    if (unused.length > 0) return unused[rng().randomInt(0, unused.length - 1)];
    return available.reduce((best, c) => (used.lastIndexOf(c.id) < used.lastIndexOf(best.id) ? c : best));
}
