import { hashcode, rng } from "../utils";
import { mixSeed } from "../utils/BbRandomGenerator";

// Player mode reseeds the shared random generator before almost every decision, from keys like "…:vote:5" and
// "…:vote:6". The generator mixes every seed (see mixSeed), so neighbouring keys' draws are independent.
export { mixSeed };

export function seedRng(key: string) {
    rng().seed(hashcode(key));
}
