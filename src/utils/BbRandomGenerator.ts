import prand from "pure-rand";
import { BehaviorSubject } from "rxjs";
import { hashcode } from "./utilities";
import { cast$ } from "../subjects/subjects";

// Seeds are mixed first (murmur3's finalizer): xorshift128+ gives nearly the same first draws for nearby seeds, and a
// small seed (0, 1, 2...) starts with draws close to zero. Mixed, every seed's draws are independent.
export function mixSeed(h: number): number {
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h | 0;
}

export class BbRandomGenerator {
    private rng: prand.RandomGenerator;

    // returns a random number between 0 and 1.
    public randomFloat(): number {
        let result: number;
        [result, this.rng] = this.rng.next();
        return result / 2147483647.0;
    }

    public randomInt(a: number, b: number): number {
        let result: number;
        [result, this.rng] = prand.uniformIntDistribution(a, b, this.rng);
        return result;
    }

    // a shuffled copy (Fisher-Yates), from this generator: the same seed always gives the same order
    public shuffle<T>(items: T[]): T[] {
        const out = [...items];
        for (let i = out.length - 1; i > 0; i--) {
            const j = this.randomInt(0, i);
            [out[i], out[j]] = [out[j], out[i]];
        }
        return out;
    }

    public flipCoin(): boolean {
        let result: number;
        [result, this.rng] = this.rng.next();
        return result % 2 === 0;
    }

    public seed(seed: number) {
        this.rng = prand.xorshift128plus(mixSeed(seed));
    }

    public constructor(seed: number) {
        this.rng = prand.xorshift128plus(mixSeed(seed));
    }
}

export function rng() {
    return rng$.value;
}

const rng$ = new BehaviorSubject(new BbRandomGenerator(0));

// eslint-disable-next-line
const castSub = cast$.subscribe({
    next: (cast) => {
        let castNames = "";
        cast.cast.forEach((houseguest) => (castNames += houseguest.name));
        rng$.next(new BbRandomGenerator(hashcode(castNames)));
    },
});
