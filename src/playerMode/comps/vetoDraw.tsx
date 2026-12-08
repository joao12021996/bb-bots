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

// A bot's houseguest's choice: whoever helps them most. Friends and allies first, and among them the ones who
// win comps (someone who'll actually win the Veto, and use it the right way).
export function botVetoPick(gs: GameState, book: AllianceBook, history: WeekRecord[], chooserId: number, options: number[], rand: Rand): number {
    const chooser = getById(gs, chooserId);
    const allies = alliesOf(book, chooserId);
    const score = (id: number) =>
        (chooser.relationships[id] || 0) + (allies.has(id) ? 0.5 : 0) + 0.12 * Math.min(4, compWins(gs, history, id)) + 0.15 * rand();
    return [...options].sort((x, y) => score(y) - score(x))[0];
}

export function drawLine(e: DrawEvent, hohId: number, name: (id: number) => string): string {
    const hoh = name(hohId);
    if (e.drawnId === undefined) return `👉 ${name(e.chooserId!)} picked ${name(e.pickedId!)}.`;
    const drawn = name(e.drawnId);
    if (e.chooserId === undefined) return `🎲 ${hoh} pulled out ${drawn}'s name. ${drawn} is playing.`;
    const why = e.drawnId === hohId ? `${hoh} pulled out their own name: houseguest's choice` : `${hoh} pulled out ${drawn}'s name, and ${drawn} is already playing: houseguest's choice`;
    return e.pickedId === undefined ? `🎲 ${why}. ${drawn} picks who plays.` : `🎲 ${why}. ${drawn} picked ${name(e.pickedId)}.`;
}

// how long one slip takes to come out of the box (see .bbb-draw-* in player-mode.css)
const SLIP_MS = 2400;

function reducedMotion(): boolean {
    return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// The HoH at the box, pulling out one slip after another. onPlayed: once the last slip is out.
export function VetoDrawShow(props: { draw: VetoDraw; player: (id: number) => Houseguest; onPlayed?: () => void }) {
    const { draw, player, onPlayed } = props;
    const slips = draw.events.filter((e) => e.drawnId !== undefined).map((e) => e.drawnId!);
    const [shown, setShown] = React.useState(0);
    const hoh = player(draw.hohId);
    const look = lookFromURL(hoh.imageURL);
    React.useEffect(() => {
        setShown(0);
        if (slips.length === 0) {
            if (onPlayed) onPlayed();
            return;
        }
        const step = reducedMotion() ? 50 : SLIP_MS;
        const timers = slips.map((_, i) => setTimeout(() => setShown(i + 1), step * (i + 1)));
        const done = setTimeout(() => onPlayed && onPlayed(), step * slips.length + 100);
        return () => {
            timers.forEach(clearTimeout);
            clearTimeout(done);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [draw]);
    if (slips.length === 0) return null;
    const current = Math.min(shown, slips.length - 1);
    const slip = player(slips[current]);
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
                {hoh.name} draws {slips.length === 1 ? "a name" : `${slips.length} names`} {slips.length > 1 && `(${Math.min(shown + 1, slips.length)} of ${slips.length})`}
            </div>
        </div>
    );
}
