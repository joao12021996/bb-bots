import React from "react";
import { BigButton, Subtle, Title } from "../ui/common";
import { CompDefinition, CompProps, SimContext, SimResult, SuddenDeath } from "./compTypes";
import { KnockoutPause, rightSoFar, useRivalsPlaying } from "./compUi";
import { chance, clamp, gaussian, pick, Rand, seededRand, shuffled } from "./random";

// ---------------- Word Scramble ----------------
// A deathmatch. Round 1 is three letters, and each round adds one, up to eight: make a word from all of them
// before the time's up or you're out. The last one standing wins.
// Ties (everyone still in goes out in the same round, or more than one gets through all six) go to sudden death,
// a word at a time (see wordLength): everyone out in the same round replay it, those who all get through it go
// on to the next; past the eight-letter word, the first to get the word wins, and if nobody gets it the next
// word has a letter fewer.

export const SCRAMBLE_FIRST = 3; // letters in the first word
export const SCRAMBLE_TOP = 8; // letters in the last
export const SCRAMBLE_ROUNDS = SCRAMBLE_TOP - SCRAMBLE_FIRST + 1;

// Seconds for a word: 10, plus 5 a letter.
export const scrambleSeconds = (letters: number) => 10 + 5 * letters;

// The words dealt, by length: everyday words, and a few from the house. Mostly words that are the only one their
// letters make; where there are others, they're in ALSO (any of them counts).
const DEALT: { [n: number]: string[] } = {
    3: ("CUP BED BOX FOX PIG JAR KEY EGG ICE INK JAM LOG PEN RUG SKY TOY VAN WEB ZIP FAN HEN MUD SIX BUS HAT SUN CAT " +
        "DOG OWL NUT EYE LEG ARM WIN BAG FIG GYM HUG JOB KID LID MIX OAK PAW SAD TAX WAX YES ZOO COW DIG FUN GUM " +
        "HIT JOY KIT").split(" "),
    4: ("FROG DUCK LAMP BOOK FISH MILK ROAD SHIP DRUM GOLF JUMP KING LION MOON NEST PARK QUIZ ROCK SALT TREE WOLF " +
        "ZERO BLUE CAKE DESK FARM GIFT HAND IRON JURY KNOT LOCK MASK OVEN PINK RING SOCK VOTE WIND BELL CORN DOVE " +
        "GOLD HILL JAZZ KICK LUCK PAWN SNOW TENT WAVE PLAN CLUB BUSH COIN FORK GLUE HORN JOKE LEAF MINT SOUP WORM " +
        "VETO").split(" "),
    5: ("PIANO HOUSE TIGER CHAIR TRAIN ZEBRA CLOWN BRUSH CANDY DRINK EAGLE FLAME GHOST HONEY JUICE KNIFE LIGHT " +
        "MONEY NURSE OCEAN PARTY QUEEN RIVER SNAKE TOAST UNCLE VOICE WATCH YOUTH CRAFT BLOCK EVICT PLANT SPOON " +
        "STORM SWING THUMB TRUCK WHALE BEACH CLOUD DREAM FRUIT GRASS HEART LUNCH MAGIC NIGHT PIZZA ROBOT SHEEP " +
        "SMILE BLIND CROWN FENCE GLOVE HORSE SPLIT DIARY LEMON").split(" "),
    6: ("GARDEN PLANET CASTLE MONKEY ORANGE PENCIL RABBIT SUMMER WINTER BUTTER CAMERA DOCTOR FINGER GUITAR HAMMER " +
        "JACKET KITTEN LADDER MARKET NAPKIN OYSTER POCKET ROCKET SCHOOL TOMATO VIOLIN WALLET YELLOW BRIDGE CANDLE " +
        "DINNER FLOWER JUNGLE LIZARD MIRROR PARROT SILVER TURTLE BANANA COOKIE BUCKET TICKET FINALE TARGET JURORS " +
        "TROPHY").split(" "),
    7: ("BALLOON CHICKEN DIAMOND KITCHEN BLANKET CABBAGE DOLPHIN FREEDOM GIRAFFE HOLIDAY JOURNEY LIBRARY MONSTER " +
        "NETWORK PUMPKIN RAINBOW TEACHER UNICORN VAMPIRE WEATHER BICYCLE CAPTAIN EXAMPLE FASHION GALLERY HUNDRED " +
        "JUSTICE MORNING VOLCANO NOMINEE EVICTED FLOATER").split(" "),
    8: ("ELEPHANT SANDWICH ALLIANCE BACKDOOR NOMINATE DINOSAUR MOUNTAIN UMBRELLA CHAMPION COMPUTER BIRTHDAY " +
        "FOOTBALL KANGAROO MAGAZINE NOTEBOOK PAINTING SKELETON SUNSHINE TREASURE VACATION PRINCESS AIRPLANE " +
        "BASEBALL CAMPAIGN CUCUMBER DAUGHTER EXERCISE FIREWORK HEADACHE LEMONADE MIDNIGHT QUESTION SCORPION " +
        "TOMORROW TRIANGLE").split(" "),
};

// Other words the same letters make, which count too.
const ALSO = (
    "ACT GOD LOW AWL TUN GEL RAM MAR GAB SUB ADS DAS KIN MUG GUY WON OWN NOW WAS SAW TEA EAT ATE ETA ARE EAR ERA " +
    "ART RAT TAR TOP POT OPT PIT TIP TEN NET NOT TON DEW WED OWE WOE ACE SIT ITS NAP PAN HUT THU BUT TUB " +
    "BARE BEAR VETO VOTE OWNS SOWN ICON LAIN NAIL LUMP PLUM RIFE FIRE TUNA AUNT ONES NOSE EONS WONT TOWN DRAY YARD " +
    "MELON LEMON PAGER GRAPE CANOE OCEAN SNEAK SNAKE COULD CLOUD EARTH HEART HATER THING NIGHT SLIME LIMES MILES SMILE " +
    "SHORE HORSE DAIRY DIARY TOAST STOAT TRUCK HONEY PHONY THUMB SPOON SNOOP " +
    "DANGER GANDER RANGED GARDEN CLEATS CASTLE FRINGE FINGER RAPTOR PARROT SLIVER LIVERS SILVER TOMATO " +
    "THICKEN KITCHEN CHEATER HECTARE TEACHER WREATHE WEATHER ALLERGY LARGELY REGALLY GALLERY REFLOAT FLOATER " +
    "INTEGRAL ALERTING RELATING ALTERING TRIANGLE"
).split(" ");

const sorted = (w: string) => w.split("").sort().join("");

// Every word that counts, by its letters in order.
const VALID: { [letters: string]: Set<string> } = {};
[...Object.values(DEALT).flat(), ...ALSO].forEach((w) => {
    const k = sorted(w);
    (VALID[k] = VALID[k] || new Set()).add(w);
});

// A word made from all of the letters that counts.
export function isScrambleWord(guess: string, letters: string[]): boolean {
    const k = sorted(letters.join(""));
    return sorted(guess) === k && !!VALID[k] && VALID[k].has(guess);
}

// Scrambled: never the word itself, nor another word the letters make.
function scramble(rand: Rand, word: string): string[] {
    for (let i = 0; i < 20; i++) {
        const letters = shuffled(rand, word.split(""));
        if (!isScrambleWord(letters.join(""), letters)) return letters;
    }
    return [...word.slice(1).split(""), word[0]];
}

export interface ScrambleWord {
    word: string;
    letters: string[];
}

// The comp's words, one for each length, the same for every player and bot.
export function generateScramble(rand: Rand): ScrambleWord[] {
    const out: ScrambleWord[] = [];
    for (let n = SCRAMBLE_FIRST; n <= SCRAMBLE_TOP; n++) {
        const word = pick(rand, DEALT[n]);
        out.push({ word, letters: scramble(rand, word) });
    }
    return out;
}

// Sudden death: a word of this length (`level`: where the tie stands, see wordLevel).
export function suddenWord(rand: Rand, level: number): ScrambleWord {
    const word = pick(rand, DEALT[wordLength(level)]);
    return { word, letters: scramble(rand, word) };
}

// Sudden death. `level` is a score: words got through (0 to 6), and past that, the eight-letter word's tiebreak:
// 6 the eight-letter word, 7 seven letters (nobody got it), 8 six letters, and so on, down to three.
export function wordLength(level: number): number {
    const l = Math.floor(level);
    if (l < SCRAMBLE_ROUNDS) return SCRAMBLE_FIRST + l;
    return Math.max(SCRAMBLE_FIRST, SCRAMBLE_TOP - (l - SCRAMBLE_ROUNDS));
}

// A sudden death word's score: everyone out keeps the level (the round's played again); everyone through goes up
// one (the next word); past the last word, nobody getting it goes up one (a letter fewer), and the quickest to get
// it is ahead of everyone.
export function suddenScore(level: number, solved: boolean, seconds: number): number {
    const l = Math.floor(level);
    if (l < SCRAMBLE_ROUNDS) return solved ? l + 1 : l;
    if (!solved) return l + 1;
    const limit = scrambleSeconds(wordLength(l));
    return l + 2 + 0.99 * (1 - clamp(seconds / limit, 0, 1));
}

function suddenText(sd: SuddenDeath): string {
    const l = Math.floor(sd.level || 0);
    const n = wordLength(l);
    if (l < SCRAMBLE_ROUNDS)
        return `one ${n}-letter word. Get it and you're through to the next; if nobody gets it, it's played again.`;
    return `one ${n}-letter word, and the first to get it wins. If nobody gets it, the next word has a letter fewer.`;
}

// One word against the clock: tap the letters in order. `onDone`: got it (and how long it took), or the time ran out.
function WordRound(props: { round: ScrambleWord; heading: string; onDone: (solved: boolean, seconds: number) => void }) {
    const { round } = props;
    const limit = scrambleSeconds(round.word.length);
    const [order, setOrder] = React.useState(() => round.letters.map((_, i) => i)); // the tiles, as shown
    const [used, setUsed] = React.useState<number[]>([]);
    const [shake, setShake] = React.useState(false);
    const [left, setLeft] = React.useState(limit);
    const [over, setOver] = React.useState<null | boolean>(null); // got it, or out of time
    const start = React.useRef(performance.now());
    const done = React.useRef(false);
    const alive = React.useRef(true);
    const shuffles = React.useRef(0);
    React.useEffect(() => () => void (alive.current = false), []);

    const end = (solved: boolean) => {
        if (done.current) return;
        done.current = true;
        const secs = (performance.now() - start.current) / 1000;
        setOver(solved);
        setTimeout(() => alive.current && props.onDone(solved, secs), solved ? 700 : 1600);
    };

    React.useEffect(() => {
        const t = setInterval(() => {
            const l = limit - (performance.now() - start.current) / 1000;
            setLeft(Math.max(0, l));
            if (l <= 0) end(false);
        }, 200);
        return () => clearInterval(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const tap = (i: number) => {
        if (over !== null || used.includes(i)) return;
        const next = [...used, i];
        setUsed(next);
        if (next.length < round.letters.length) return;
        const guess = next.map((n) => round.letters[n]).join("");
        if (isScrambleWord(guess, round.letters)) return end(true);
        setShake(true);
        setTimeout(() => {
            if (!alive.current) return;
            setShake(false);
            setUsed([]);
        }, 450);
    };

    const typed = used.map((n) => round.letters[n]).join("");
    return (
        <div>
            <Title>{props.heading}</Title>
            <Subtle>
                {over === true
                    ? "✅ Got it!"
                    : over === false
                      ? `⏰ Time's up! It was ${round.word}.`
                      : `⏳ ${Math.ceil(left)}s to make a word from all ${round.letters.length} letters`}
            </Subtle>
            <div
                style={{
                    minHeight: 52,
                    fontSize: "2rem",
                    fontWeight: 800,
                    letterSpacing: 4,
                    color: shake ? "#ff6b6b" : over === true ? "#2ecc71" : undefined,
                    transform: shake ? "translateX(6px)" : "none",
                    transition: "transform 60ms",
                }}
            >
                {typed || "…"}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 6, maxWidth: 440, margin: "0 auto" }}>
                {order.map((i) => (
                    <button
                        type="button"
                        key={i}
                        className="button is-medium"
                        disabled={used.includes(i) || over !== null}
                        style={{ width: 48, fontWeight: 800, touchAction: "manipulation" }}
                        onClick={() => tap(i)}
                    >
                        {round.letters[i]}
                    </button>
                ))}
            </div>
            <div style={{ marginTop: 8 }}>
                <BigButton kind="light" onClick={() => over === null && setUsed(used.slice(0, -1))}>
                    ⌫ Undo
                </BigButton>
                <BigButton
                    kind="light"
                    onClick={() => {
                        if (over !== null) return;
                        shuffles.current++;
                        setOrder(shuffled(seededRand(shuffles.current * 7919 + round.letters.length), order));
                    }}
                >
                    🔀 Shuffle
                </BigButton>
            </div>
        </div>
    );
}

function Scramble(props: CompProps) {
    const rivals = useRivalsPlaying(); // online: other players still playing
    const sd = props.suddenDeath;
    const [words] = React.useState(() => (sd ? [suddenWord(props.rand, sd.level || 0)] : generateScramble(props.rand)));
    const [index, setIndex] = React.useState(0);
    const [cleared, setCleared] = React.useState<number | null>(null); // between rounds: who's out

    if (sd) {
        return (
            <WordRound
                round={words[0]}
                heading={`Sudden death: a ${words[0].word.length}-letter word`}
                onDone={(solved, secs) => props.recordAnswer && props.recordAnswer(0, solved, Math.round(secs * 10) / 10)}
            />
        );
    }

    if (cleared !== null) {
        return (
            <KnockoutPause
                opponents={props.opponents}
                cleared={cleared}
                first={cleared === 1}
                what={(n) => `${n + SCRAMBLE_FIRST - 1}-letter word`}
                onWin={() => props.finish(cleared)}
                onNext={() => {
                    if (props.pauseClock) props.pauseClock(false);
                    setCleared(null);
                    setIndex(cleared);
                }}
            />
        );
    }
    return (
        <WordRound
            key={index}
            round={words[index]}
            heading={`Round ${index + 1} of ${SCRAMBLE_ROUNDS}: ${words[index].word.length} letters`}
            onDone={(solved, secs) => {
                if (props.recordAnswer) props.recordAnswer(index, solved, Math.round(secs * 10) / 10);
                if (!solved) return props.finish(index);
                const n = index + 1;
                props.report(n);
                if (n >= SCRAMBLE_ROUNDS) return props.finish(n);
                if (props.opponents.length > 0 || rivals) {
                    if (props.pauseClock) props.pauseClock(true);
                    setCleared(n);
                } else setIndex(n);
            }}
        />
    );
}

// A bot's go at a word: longer words are harder, and the better the bot, the quicker.
function botWord(letters: number, skill: number, noise: Rand): { solved: boolean; seconds: number } {
    const p = clamp(0.98 - (letters - SCRAMBLE_FIRST) * (0.06 + 0.1 * (1 - skill)) + 0.05 * gaussian(noise), 0.05, 0.99);
    const limit = scrambleSeconds(letters);
    if (!chance(noise, p)) return { solved: false, seconds: limit };
    const seconds = limit * clamp((0.12 + 0.5 * (1 - skill)) * (1 + 0.3 * gaussian(noise)), 0.06, 0.95);
    return { solved: true, seconds: Math.round(seconds * 10) / 10 };
}

function simulateScramble(ctx: SimContext, skill: number, noise: Rand): SimResult {
    if (ctx.level !== undefined) {
        // sudden death: one word
        const { solved, seconds } = botWord(wordLength(ctx.level), skill, noise);
        return { score: suddenScore(ctx.level, solved, seconds), answers: [solved], picks: [seconds] };
    }
    const answers: boolean[] = [];
    const picks: number[] = [];
    for (let n = SCRAMBLE_FIRST; n <= SCRAMBLE_TOP; n++) {
        const { solved, seconds } = botWord(n, skill, noise);
        answers.push(solved);
        picks.push(seconds);
        if (!solved) break;
    }
    return { score: rightSoFar({ answers }, SCRAMBLE_ROUNDS), answers, picks };
}

export const ScrambleComp: CompDefinition = {
    id: "word-scramble",
    name: "Word Scramble",
    emoji: "🔤",
    kind: "skill",
    rules: `A deathmatch. Make a word from all the letters before the time's up (10 seconds, plus 5 a letter), or you're out. The first word has ${SCRAMBLE_FIRST} letters, and each round adds one, up to ${SCRAMBLE_TOP}. The last one standing wins. If everyone still in goes out in the same round, it's played again; if more than one gets through the ${SCRAMBLE_TOP}-letter word, the first to get the next word wins (and if nobody does, the one after has a letter fewer).`,
    maxSeconds: 420,
    Component: Scramble,
    simulate: simulateScramble,
    botScore: (p) => clamp(Math.round(1 + 5 * p), 0, SCRAMBLE_ROUNDS),
    format: (s) => (s >= SCRAMBLE_ROUNDS ? `all ${SCRAMBLE_ROUNDS} words` : `${Math.floor(s)} ${Math.floor(s) === 1 ? "word" : "words"}`),
    // the comp: words got through. Sudden death: see suddenScore
    progress: (r, n, ctx) =>
        ctx.level !== undefined
            ? suddenScore(ctx.level, !!(r.answers || [])[0], Number((r.picks || [])[0]) || 0)
            : rightSoFar(r, n),
    suddenRounds: 12,
    suddenText,
    staged: true,
};
