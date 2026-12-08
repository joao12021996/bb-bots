import React from "react";
import { Houseguest } from "../../model";
import { BigButton, Face, Grid, Panel, Subtle, Title } from "../ui/common";
import { Sip, WineSip } from "./wineSip";

// Knockout: two houseguests duel on a closest-number question. The loser is out of the comp, and the winner
// picks the next two to face off, so everyone sees who the winner is gunning for. Last one standing wins.

export const KNOCKOUT_ID = "knockout";

export const KNOCKOUT_RULES =
    "Knockout! Two houseguests duel on one closest-number question. The loser is out, and the winner picks the next two to face off. " +
    "Choose carefully: the whole house sees who you send into a duel. The last one standing wins.";

// What has happened since the last time the players looked: the duels, who's out, and who's still in.
export function KnockoutBoard(props: {
    title: string;
    lines: string[];
    remaining: Houseguest[];
    out: Houseguest[];
    winner?: Houseguest;
    youWon?: boolean;
    emoji?: string; // other last-one-standing comps (Tainted Wine) reuse this board
    name?: string;
    captions?: { [id: number]: string }; // a caption under each houseguest still in, instead of "still in"
    sip?: Sip; // Tainted Wine: the glass just drunk, with the two who drank it
    player?: (id: number) => Houseguest;
    onDone: () => void;
}) {
    // Tainted Wine: what happened is told only once the glass has been seen drunk
    const [playedSip, setPlayedSip] = React.useState<Sip | undefined>(undefined);
    const told = !props.sip || playedSip === props.sip;
    const sip = props.sip;
    // until then, whoever that glass knocked out still stands with the rest
    const justOut = !told && sip && sip.out ? sip.victimId : undefined;
    const remaining = justOut === undefined ? props.remaining : [...props.remaining, ...props.out.filter((hg) => hg.id === justOut)];
    const out = props.out.filter((hg) => hg.id !== justOut);
    const winner = told ? props.winner : undefined;
    return (
        <Panel>
            <div className="bbb-comp-header">
                <div className="bbb-comp-emoji">{props.emoji || "⚔️"}</div>
                <Title>{props.name || "Knockout"}</Title>
                <Subtle>{props.title}</Subtle>
            </div>
            {winner && (
                <div className="bbb-winner">
                    <img src={winner.imageURL} alt="" />
                    <div>
                        <div className="bbb-winner-label">🏆 Winner</div>
                        <div className="bbb-winner-name">
                            {winner.name}
                            {props.youWon ? " (you!)" : ""}
                        </div>
                    </div>
                </div>
            )}
            {props.sip && props.player && (
                <WineSip
                    sip={props.sip}
                    pourer={props.player(props.sip.pourerId)}
                    drinker={props.player(props.sip.drinkerId)}
                    onPlayed={() => setPlayedSip(sip)}
                />
            )}
            {told && (
                <div className="bbb-log">
                    {props.lines.map((line, i) => (
                        <p key={i}>{line}</p>
                    ))}
                </div>
            )}
            <Grid>
                {remaining.map((hg) => (
                    <Face key={hg.id} hg={hg} small={true} caption={told ? (props.captions && props.captions[hg.id]) || "still in" : "…"} />
                ))}
                {out.map((hg) => (
                    <Face key={hg.id} hg={hg} small={true} dim={true} caption="out" />
                ))}
            </Grid>
            <BigButton onClick={props.onDone}>Continue</BigButton>
        </Panel>
    );
}
