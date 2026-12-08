// Playing the standings, in comps where bots see the scores between rounds (the dice comps). Only the win counts:
// losing by 1 or by 10 is the same. So in the last two rounds a bot plays for the best chance of finishing ahead
// of the leader, not for the most points: behind, it takes the risk it needs; ahead, it plays it safe.

// A round's outcomes when playing to a given mark: [score, probability] pairs.
export type Outcomes = [number, number][];

// What the players have scored each round so far, by player: bots play alongside them, a round at a time, and see
// these between rounds. A round a player hasn't played yet (or one a bot can't know about) counts as par.
export type HumanRounds = { [id: number]: (number | string)[] };

// The leader among everyone else after `round` rounds: other bots' scores so far, and the players' (par for a
// round not known). Undefined: nobody else is playing.
export function leaderOf(round: number, totals: { [id: number]: number }, me: number, humans: HumanRounds, par: number): number | undefined {
    const human = (rounds: (number | string)[]) => {
        let t = 0;
        for (let k = 0; k < round; k++) t += rounds[k] === undefined ? par : Number(rounds[k]) || 0;
        return t;
    };
    const rivals = [
        ...Object.keys(totals).map(Number).filter((id) => id !== me).map((id) => totals[id]),
        ...Object.keys(humans).map(Number).filter((id) => id !== me).map((id) => human(humans[id] || [])),
    ];
    return rivals.length > 0 ? Math.max(...rivals) : undefined;
}

// The best mark with a few rounds left, worked out exactly: the chance of finishing ahead of a leader who plays
// the usual (best on average) way, for every mark, through to the end. Ties go to the mark nearest the usual one.
export class StandingsPlay {
    private values = new Map<string, number>();
    private bests = new Map<string, number>();
    private outcomes = new Map<number, Outcomes>();

    constructor(
        private marks: number[],
        private outcomesOf: (mark: number) => Outcomes,
        private usual: number,
        private maxLead: number
    ) {}

    private play(mark: number): Outcomes {
        let o = this.outcomes.get(mark);
        if (!o) this.outcomes.set(mark, (o = this.outcomesOf(mark)));
        return o;
    }

    // the chance of finishing ahead (a tie is half), with `left` rounds to go and `lead` points ahead
    private value(left: number, lead: number): number {
        if (left === 0) return lead > 0 ? 1 : lead === 0 ? 0.5 : 0;
        lead = Math.max(-this.maxLead, Math.min(this.maxLead, lead));
        const key = `${left}:${lead}`;
        const known = this.values.get(key);
        if (known !== undefined) return known;
        this.solve(left, lead);
        return this.values.get(key)!;
    }

    private solve(left: number, lead: number) {
        const theirs = this.play(this.usual);
        let best = -1;
        let bestMark = this.usual;
        this.marks.forEach((mark) => {
            let v = 0;
            this.play(mark).forEach(([x, px]) => theirs.forEach(([y, py]) => (v += px * py * this.value(left - 1, lead + x - y))));
            const better = v > best + 1e-9 || (Math.abs(v - best) <= 1e-9 && Math.abs(mark - this.usual) < Math.abs(bestMark - this.usual));
            if (better) {
                best = Math.max(best, v);
                bestMark = mark;
            }
        });
        this.values.set(`${left}:${lead}`, best);
        this.bests.set(`${left}:${lead}`, bestMark);
    }

    // The best mark this round, or undefined if it's too early (more than two rounds left) or nobody's playing.
    best(round: number, rounds: number, mine: number, leader: number | undefined): number | undefined {
        const left = rounds - round;
        if (left > 2 || leader === undefined) return undefined;
        const lead = Math.max(-this.maxLead, Math.min(this.maxLead, mine - leader));
        const key = `${left}:${lead}`;
        if (!this.bests.has(key)) this.solve(left, lead);
        return this.bests.get(key);
    }
}

// A bot's mark for this round: its usual one, moved towards what the standings call for. The better the bot, the
// more it plays the standings (a perfect one goes all the way).
export function hedged(usual: number, target: number | undefined, skill: number): number {
    return target === undefined ? usual : Math.round(usual + skill * (target - usual));
}
