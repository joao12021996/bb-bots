import { play } from "../../sound/sound";
import React from "react";
import { Houseguest } from "../../model";
import { Answer, answerLabels, BEST_MOVES, impactStars, JuryQuestion, Move } from "../social/finale";
import { BigButton, Panel, Subtle, Title } from "./common";

// The final-two speech: tick the moves you'll own up to.
export function OwnMovesPrompt(props: { finalist: Houseguest; moves: Move[]; onDone: (ids: string[]) => void }) {
    const [owned, setOwned] = React.useState<string[]>([]);
    const [sent, setSent] = React.useState(false);
    const credits = owned.filter((id) => props.moves.some((m) => m.id === id && m.kind === "credit")).length;
    const full = (m: Move) => m.kind === "credit" && !owned.includes(m.id) && credits >= BEST_MOVES;
    const toggle = (m: Move) => {
        if (owned.includes(m.id)) setOwned(owned.filter((o) => o !== m.id));
        else if (!full(m)) setOwned([...owned, m.id]);
    };
    const section = (kind: "grudge" | "credit", title: string, hint: string) => {
        const list = props.moves.filter((m) => m.kind === kind);
        if (list.length === 0) return null;
        return (
            <div className="bbb-card-box">
                <div className="bbb-card-title">{title}</div>
                <p style={{ opacity: 0.75 }}>{hint}</p>
                {list.map((m) => (
                    <label key={m.id} className="bbb-move" style={full(m) ? { opacity: 0.5 } : undefined}>
                        <input type="checkbox" checked={owned.includes(m.id)} disabled={full(m)} onChange={() => toggle(m)} />
                        <span>
                            {m.text}
                            {m.kind === "credit" && m.impact !== undefined && (
                                <span title="How big a move it was" style={{ marginLeft: 6 }}>
                                    {impactStars(m.impact)}
                                </span>
                            )}
                        </span>
                    </label>
                ))}
            </div>
        );
    };
    return (
        <Panel>
            <Title>🎤 Final two speech</Title>
            <Subtle>
                {props.finalist.name}, this is your last chance to make your case to the jury. Which moves will you own up to? Jurors who
                judge the game respect a player who owns it. Jurors who vote with their hearts want honesty, but not bragging.
            </Subtle>
            {section("grudge", "😬 What the jury holds against you", "Dodge these, and the jurors who were on the other end of them will notice.")}
            {section(
                "credit",
                `🏆 Your best moves (${credits}/${BEST_MOVES})`,
                `Pick up to ${BEST_MOVES} moves you're proudest of. The bigger the move (⭐⭐⭐: taking out a comp beast), the more it impresses jurors who judge the game. Bragging about what you did to a juror won't win their vote.`
            )}
            <BigButton
                kind="success"
                disabled={sent}
                onClick={() => {
                    setSent(true);
                    props.onDone(owned);
                }}
            >
                Give my speech ({owned.length} owned)
            </BigButton>
        </Panel>
    );
}

// A juror asks a finalist a question.
export function JuryQuestionPrompt(props: { juror: Houseguest; finalist: Houseguest; question: JuryQuestion; onAnswer: (a: Answer) => void }) {
    const [sent, setSent] = React.useState(false);
    const labels = answerLabels(props.question);
    const pick = (a: Answer) => {
        if (sent) return;
        setSent(true);
        props.onAnswer(a);
    };
    return (
        <Panel>
            <Title>❓ A question from the jury</Title>
            <div className="bbb-asker">
                <img src={props.juror.imageURL} alt="" />
                <b>{props.juror.name}</b>
            </div>
            <div className="bbb-quote">“{props.question.question}”</div>
            {props.question.hint && <Subtle>🧠 {props.question.hint}</Subtle>}
            <Subtle>{props.finalist.name}, how do you answer?</Subtle>
            <div>
                {(["own", "sorry", "deny"] as Answer[]).map((a) => (
                    <BigButton key={a} kind={a === "deny" ? "warning" : a === "own" ? "info" : "success"} disabled={sent} onClick={() => pick(a)}>
                        {labels[a]}
                    </BigButton>
                ))}
            </div>
        </Panel>
    );
}

// Finale night: the votes are read one at a time, until someone has enough to win.
export function JuryReveal(props: {
    finalists: Houseguest[];
    jurors: Houseguest[];
    votes: { jurorId: number; finalistId: number }[]; // in reading order
    onDone: () => void;
}) {
    const [read, setRead] = React.useState(0);
    const majority = Math.floor(props.votes.length / 2) + 1;
    const shown = props.votes.slice(0, read);
    const count = (id: number) => shown.filter((v) => v.finalistId === id).length;
    const winner = props.finalists.find((f) => count(f.id) >= majority);
    const juror = (id: number) => props.jurors.find((j) => j.id === id)!;
    const last = shown[shown.length - 1];
    const won = !!winner;
    // once someone has won, the votes left unread: shown too, so everyone sees how the jury really split
    const unread = winner ? props.votes.slice(read) : [];
    React.useEffect(() => {
        if (won) play("fanfare");
        else if (read > 0) play("vote");
    }, [read, won]);
    return (
        <Panel>
            <Title>🗳️ Finale night</Title>
            <Subtle>
                {winner
                    ? `That's ${majority} votes.`
                    : read === 0
                    ? `The jury has voted. I'll now read the votes. ${majority} votes wins The Houseguests.`
                    : "Next vote…"}
            </Subtle>
            <div className="bbb-reveal-board">
                {props.finalists.map((f) => (
                    <div key={f.id} className={`bbb-reveal-finalist ${winner && winner.id === f.id ? "is-winner" : ""}`}>
                        <img src={f.imageURL} alt="" />
                        <b>{f.name}</b>
                        <div className="bbb-reveal-keys">
                            {shown
                                .filter((v) => v.finalistId === f.id)
                                .map((v) => (
                                    <span key={v.jurorId} title={juror(v.jurorId).name}>
                                        🔑
                                    </span>
                                ))}
                            {unread
                                .filter((v) => v.finalistId === f.id)
                                .map((v) => (
                                    <span key={v.jurorId} className="is-unread" title={`${juror(v.jurorId).name} (not read out)`}>
                                        🔑
                                    </span>
                                ))}
                        </div>
                        <div className="bbb-reveal-count">
                            {count(f.id)}
                            {unread.some((v) => v.finalistId === f.id) && (
                                <span className="bbb-reveal-final"> → {props.votes.filter((v) => v.finalistId === f.id).length}</span>
                            )}
                        </div>
                    </div>
                ))}
            </div>
            {last && !winner && (
                <div className="bbb-quote" key={read}>
                    🔑 {juror(last.jurorId).name}'s key: “I vote for {props.finalists.find((f) => f.id === last.finalistId)!.name} to win The Houseguests.”
                </div>
            )}
            {winner ? (
                <div>
                    <div className="bbb-winner">
                        <img src={winner.imageURL} alt="" />
                        <div>
                            <div className="bbb-winner-label">🏆 The winner of The Houseguests</div>
                            <div className="bbb-winner-name">{winner.name}</div>
                        </div>
                    </div>
                    {unread.length > 0 && (
                        <div className="bbb-reveal-rest">
                            <Subtle>The rest of the votes, never read out on the night:</Subtle>
                            <ul>
                                {unread.map((v) => (
                                    <li key={v.jurorId}>
                                        🔑 {juror(v.jurorId).name} voted for {props.finalists.find((f) => f.id === v.finalistId)!.name}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    <BigButton onClick={props.onDone}>Continue</BigButton>
                </div>
            ) : (
                <BigButton kind="success" onClick={() => setRead(read + 1)}>
                    {read === 0 ? "Read the first vote" : "Read the next vote"}
                </BigButton>
            )}
        </Panel>
    );
}
