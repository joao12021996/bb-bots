// A knockout bracket for comps played two at a time (Tainted Wine, Memory Duel). Each round, everyone still in is
// paired off in order, and the winners go through. With an odd number, the last one gets a bye: they go through
// without playing, and play first in the next round.
export interface BracketPair {
    pair: [number, number];
    // the first pair of a round: its number, every pair in it, and who has the bye
    roundStart?: { round: number; pairs: [number, number][]; bye?: number };
}

export class Bracket {
    public round = 0;
    private pending: number[] = []; // still to play this round, in order
    private through: number[] = []; // won this round
    private bye: number | undefined;
    private fresh = false;

    constructor(order: number[]) {
        this.start(order);
    }

    private start(list: number[]) {
        this.round++;
        this.pending = [...list];
        this.bye = this.pending.length % 2 === 1 ? this.pending.pop() : undefined;
        this.through = [];
        this.fresh = true;
    }

    // The next two to play, or null: one is left, and they've won.
    public next(): BracketPair | null {
        if (this.pending.length < 2) {
            const on = this.bye !== undefined ? [this.bye, ...this.through] : this.through;
            if (on.length <= 1) return null;
            this.start(on);
        }
        const pair = this.pending.splice(0, 2) as [number, number];
        if (!this.fresh) return { pair };
        this.fresh = false;
        const pairs: [number, number][] = [pair];
        for (let i = 0; i + 1 < this.pending.length; i += 2) pairs.push([this.pending[i], this.pending[i + 1]]);
        return { pair, roundStart: { round: this.round, pairs, bye: this.bye } };
    }

    public won(id: number) {
        this.through.push(id);
    }

    // where someone stands this round
    public status(id: number): "through" | "bye" | "waiting" {
        if (this.through.includes(id)) return "through";
        if (this.bye === id) return "bye";
        return "waiting";
    }
}

// "Round 2: A vs B, C vs D. E has a bye: through to the next round, and plays first in it."
export function roundLine(start: NonNullable<BracketPair["roundStart"]>, name: (id: number) => string): string {
    const pairs = start.pairs.map(([a, b]) => `${name(a)} vs ${name(b)}`).join(", ");
    const final = start.pairs.length === 1 && start.bye === undefined;
    const bye = start.bye !== undefined ? ` ${name(start.bye)} has a bye: through to the next round, and plays first in it.` : "";
    return `🏁 ${final ? "The final" : `Round ${start.round}`}: ${pairs}.${bye}`;
}
