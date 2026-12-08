import React from "react";
import { cartoonURL, lookFromURL, skinColor } from "../../cartoon/cartoon";
import { GameState, getById, Houseguest } from "../../model";
import { WeekRecord } from "../history";
import { AllianceBook, alliesOf } from "../social/alliances";
import { Rand } from "./random";

// The draw for the Veto: the Head of Household pulls names out of a box, one at a time, until the comp is full.
// A name that's already playing (or the HoH's own) is houseguest's choice: that houseguest picks who plays.

export interface DrawEvent {
    drawnId?: number; // the name on the slip (left out when this is only the pick, after a player made it)
    chooserId?: number; // houseguest's choice: who picked
    pickedId?: number; // who they picked (left out while a player is still deciding)
}

export interface VetoDraw {
    hohId: number;
    events: DrawEvent[]; // what's happened since the board was last shown
    newIds: number[]; // who joined the comp in those events (kept back until the slips have come out)
}

// Comp wins the whole house can see: HoHs, Vetoes, Block Breakers.
export function compWins(gs: GameState, history: WeekRecord[], id: number): number {
    const hg = getById(gs, id);
    return hg.hohWins + hg.povWins + history.filter((w) => w.blockbusterId === id).length;
}

export function compRecord(gs: GameState, history: WeekRecord[], id: number): string {
    const hg = getById(gs, id);
    const bb = history.filter((w) => w.blockbusterId === id).length;
    const parts = [`👑 ${hg.hohWins}`, `🏅 ${hg.povWins}`, ...(bb > 0 ? [`🛡️ ${bb}`] : [])];
    return parts.join(" ");
}

// A bot's houseguest's choice, in this order: friends, then allies, then whoever it doesn't feel strongly about,
// and enemies last. Among friends and allies, the ones who win comps (they might win the Veto, and use it the right
// way); among the rest, the ones who don't (they won't win it). An enemy who's done terribly in comps is as safe a
// pick as a stranger, and an enemy who's a comp beast is never picked if there's anyone else. A bot goes only by
// how it feels and the comp wins the whole house has seen: never anyone's Social or Comp scores.
export function botVetoPick(gs: GameState, book: AllianceBook, history: WeekRecord[], chooserId: number, options: number[], rand: Rand): number {
    const chooser = getById(gs, chooserId);
    const allies = alliesOf(book, chooserId);
    const feel = (id: number) => chooser.relationships[id] || 0;
    const wins = (id: number) => compWins(gs, history, id);
    const beast = (id: number) => wins(id) >= 2;
    const terrible = (id: number) => wins(id) === 0 && history.length >= 3; // enough comps gone by to tell
    const tier = (id: number) => {
        if (feel(id) > FRIEND) return 0;
        if (allies.has(id)) return 1;
        if (feel(id) > ENEMY) return 2;
        if (terrible(id)) return 3; // a weak enemy: as good as a stranger
        return beast(id) ? 5 : 4;
    };
    const tieBreak: { [id: number]: number } = {};
    options.forEach((id) => (tieBreak[id] = rand()));
    const rank = (id: number): number[] => {
        const t = tier(id);
        // friends and allies: the strongest first; everyone else: the weakest first
        const strength = t <= 1 ? -wins(id) : wins(id);
        return [t === 3 ? 2 : t, strength, t === 3 ? 1 : 0, -feel(id), tieBreak[id]];
    };
    const cmp = (x: number, y: number) => {
        const a = rank(x);
        const b = rank(y);
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
        return 0;
    };
    return [...options].sort(cmp)[0];
}

// how a bot feels about someone, as in feelingLabel: friendly above FRIEND, wary or an enemy at ENEMY or below
const FRIEND = 0.25;
const ENEMY = -0.25;

export function drawLine(e: DrawEvent, hohId: number, name: (id: number) => string): string {
    const hoh = name(hohId);
    if (e.drawnId === undefined) return `👉 ${name(e.chooserId!)} picked ${name(e.pickedId!)}.`;
    const drawn = name(e.drawnId);
    if (e.chooserId === undefined) return `🎲 ${hoh} pulled out ${drawn}'s name. ${drawn} is playing.`;
    const why = e.drawnId === hohId ? `${hoh} pulled out their own name: houseguest's choice` : `${hoh} pulled out ${drawn}'s name, and ${drawn} is already playing: houseguest's choice`;
    return e.pickedId === undefined ? `🎲 ${why}. ${drawn} picks who plays.` : `🎲 ${why}. ${drawn} picked ${name(e.pickedId)}.`;
}

// how long one slip takes to come out of the box, and one houseguest's choice to be made (see .bbb-draw-* in
// player-mode.css)
const SLIP_MS = 3600;
const PICK_MS = 3600;

// What the cartoon shows, one after another: a slip coming out of the box, or someone picking who plays.
type Beat = { slip: number } | { chooserId: number; pickedId: number };

function beatsOf(events: DrawEvent[]): Beat[] {
    const beats: Beat[] = [];
    events.forEach((e) => {
        if (e.drawnId !== undefined) beats.push({ slip: e.drawnId });
        if (e.chooserId !== undefined && e.pickedId !== undefined) beats.push({ chooserId: e.chooserId, pickedId: e.pickedId });
    });
    return beats;
}

// A houseguest, as a cartoon (or their photo, in a circle).
function Figure(props: { hg: Houseguest; className: string }) {
    const look = lookFromURL(props.hg.imageURL);
    return (
        <div className={`${props.className}${look ? "" : " is-photo"}`}>
            <img src={look ? cartoonURL(look, { bare: true }) : props.hg.imageURL} alt={props.hg.name} />
        </div>
    );
}

function reducedMotion(): boolean {
    return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// The HoH at the box, pulling out one slip after another; a name that's already playing picks who plays next, and
// the cartoon shows them pick. onPlayed: once it's all been shown.
export function VetoDrawShow(props: { draw: VetoDraw; player: (id: number) => Houseguest; onPlayed?: () => void }) {
    const { draw, player, onPlayed } = props;
    const beats = beatsOf(draw.events);
    const slips = beats.filter((b): b is { slip: number } => "slip" in b);
    const [shown, setShown] = React.useState(0);
    const hoh = player(draw.hohId);
    const look = lookFromURL(hoh.imageURL);
    React.useEffect(() => {
        setShown(0);
        if (beats.length === 0) {
            if (onPlayed) onPlayed();
            return;
        }
        const fast = reducedMotion();
        let at = 0;
        const timers = beats.map((b, i) => {
            at += fast ? 50 : "slip" in b ? SLIP_MS : PICK_MS;
            return setTimeout(() => setShown(i + 1), at);
        });
        const done = setTimeout(() => onPlayed && onPlayed(), at + 100);
        return () => {
            timers.forEach(clearTimeout);
            clearTimeout(done);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [draw]);
    if (beats.length === 0) return null;
    const current = Math.min(shown, beats.length - 1);
    const beat = beats[current];
    if (!("slip" in beat)) {
        const chooser = player(beat.chooserId);
        const picked = player(beat.pickedId);
        return (
            <div className="bbb-draw">
                <div className="bbb-draw-stage" key={`p${current}`}>
                    <Figure hg={chooser} className="bbb-draw-chooser" />
                    <div className="bbb-draw-point" aria-hidden="true">
                        👉
                    </div>
                    <div className="bbb-draw-picked">
                        <img src={picked.imageURL} alt="" />
                        <span>{picked.name}</span>
                    </div>
                </div>
                <div className="bbb-draw-caption">
                    🎲 Houseguest's choice: {chooser.name} picks {picked.name}
                </div>
            </div>
        );
    }
    const slipNo = slips.indexOf(beat) + 1;
    const slip = player(beat.slip);
    return (
        <div className="bbb-draw">
            <div className="bbb-draw-stage">
                <div className={`bbb-draw-hoh${look ? "" : " is-photo"}`}>
                    <img src={look ? cartoonURL(look, { bare: true }) : hoh.imageURL} alt={hoh.name} />
                </div>
                <div className="bbb-draw-hand" key={`h${current}`} style={{ background: look ? skinColor(look) : "#e8ad7e" }} />
                <div className="bbb-draw-slip" key={`s${current}`}>
                    <img src={slip.imageURL} alt="" />
                    <span>{slip.name}</span>
                </div>
                <div className="bbb-draw-box">
                    <span>🏅 VETO</span>
                </div>
            </div>
            <div className="bbb-draw-caption">
                {hoh.name} draws {slips.length === 1 ? "a name" : `${slips.length} names`} {slips.length > 1 && `(${slipNo} of ${slips.length})`}
            </div>
        </div>
    );
}
