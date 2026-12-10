import React from "react";
import { PlayerModeController } from "../playerModeController";
import { Pledge, reputation, reputationLabel } from "../social/promises";
import { aliveMembers } from "../social/alliances";
import { Subtle, whenDone } from "./common";
import { INTEREST_EVENTS } from "../social/interests";
import { OWN_DIARY_MAX } from "../controllerHouse";

// The player's word: promises they made and were made, how each turned out, and their reputation.
export function PromiseList(props: { controller: PlayerModeController; actorId: number }) {
    const { controller, actorId } = props;
    const ledger = controller.ledger;
    const week = controller.gameState.phase;
    const name = (id: number) => controller.player(id).name;
    const mine = ledger.pledges
        .filter((p) => (p.fromId === actorId || p.toId === actorId) && p.status !== "void")
        // a promise to you that was broken behind your back stays "open" as far as you know
        .filter((p) => !(p.toId === actorId && p.status === "broken" && !p.known))
        .slice(-10)
        .reverse();
    const rep = reputationLabel(reputation(ledger, actorId));
    // pawns: who went up for whom (see askPawn), while both are still in the house
    const favors = (controller.state.pawnFavors || []).filter(
        (f) => (f.hohId === actorId || f.pawnId === actorId) && !controller.player(f.hohId).isEvicted && !controller.player(f.pawnId).isEvicted
    );
    // this week's other deals: comps thrown for you, a vote promised for the veto, a final-three pact
    const extras: string[] = [
        ...(controller.state.week.throws || [])
            .filter((t) => t.forId === actorId)
            .map((t) => `⏳ ${name(t.botId)} → you: throw the ${t.role === "hoh" ? "HoH comp" : "veto comp"}`),
        ...(controller.state.week.throwPromises || [])
            .filter((t) => t.humanId === actorId)
            .map((t) => `⏳ You → ${name(t.forId)}: throw the ${t.role === "hoh" ? "HoH comp" : "veto comp"}`),
        ...(controller.state.week.voteFavours || [])
            .filter((f) => f.forId === actorId)
            .map((f) => `⏳ ${name(f.botId)} → you: vote out ${name(f.targetId)} (for the veto)`),
        ...controller.pacts
            .filter((p) => p.ids.includes(actorId) && p.ids.every((id) => !controller.player(id).isEvicted))
            .map((p) => `🤝 Final-three pact with ${p.ids.filter((id) => id !== actorId).map(name).join(" and ")}`),
    ];
    const what = (p: Pledge) => {
        if (p.kind === "final2") return "final two together";
        if (p.kind === "vote") return "no vote to evict";
        if (p.kind === "veto") return p.aboutId !== undefined ? `the veto on ${name(p.aboutId)}` : "the veto";
        if (p.kind === "noVeto") return "nominations stay the same";
        if (p.week === week) return "safety this week";
        if (p.week === week + 1) return "safety next week";
        return "safety";
    };
    const status = (p: Pledge) => {
        if (p.status === "kept") return "✅ kept";
        if (p.status === "broken" && p.fromId === actorId && !p.known) return "🤫 broken (secretly)";
        if (p.status === "broken") return "💔 broken";
        return "⏳";
    };
    return (
        <div className="bbb-card-box">
            <div className="bbb-card-title">
                📒 Your word · {rep.emoji} {rep.label}
            </div>
            {favors.map((f, i) => (
                <p key={`pawn-${i}`}>
                    {f.agreed ? "🙋" : "😠"}{" "}
                    {f.hohId === actorId
                        ? f.agreed
                            ? `${name(f.pawnId)} went up as your pawn (week ${f.week}): they're owed one`
                            : `You nominated ${name(f.pawnId)} after they said no (week ${f.week})`
                        : f.agreed
                        ? `You went up as ${name(f.hohId)}'s pawn (week ${f.week}): they owe you one`
                        : `${name(f.hohId)} nominated you after you said no (week ${f.week})`}
                </p>
            ))}
            {extras.map((t, i) => (
                <p key={`extra-${i}`}>{t}</p>
            ))}
            {mine.length === 0 && favors.length === 0 && extras.length === 0 ? (
                <p>No promises yet, either way.</p>
            ) : mine.length === 0 ? null : (
                mine.map((p) => (
                    <p key={p.id}>
                        {status(p)} {p.fromId === actorId ? `You → ${name(p.toId)}` : `${name(p.fromId)} → you`}: {what(p)}
                    </p>
                ))
            )}
        </div>
    );
}

// Vote counting: what everyone said they'd do (not necessarily what they'll do).
export function VoteCount(props: { controller: PlayerModeController; actorId: number }) {
    const { controller, actorId } = props;
    const nomIds = controller.state.week.nomineeIds || [];
    if (nomIds.length < 2) return null;
    const rows = controller.tally(actorId);
    const counts = nomIds.map((id) => ({ id, n: rows.filter((r) => r.said === id).length }));
    const unknown = rows.filter((r) => r.said === undefined).length;
    return (
        <div className="bbb-card-box">
            <div className="bbb-card-title">🗳️ Your vote count</div>
            <p>
                {counts.map((c) => `${controller.player(c.id).name}: ${c.n}`).join(" · ")}
                {unknown > 0 ? ` · ${unknown} unknown` : ""}
            </p>
            {rows.map((r) => (
                <p key={r.hg.id} style={{ opacity: r.said === undefined ? 0.6 : 1 }}>
                    {r.hg.name}:{" "}
                    {r.said !== undefined
                        ? `says evict ${controller.player(r.said).name}`
                        : controller.isHuman(r.hg)
                        ? "a player, can't ask"
                        : "not asked yet"}
                </p>
            ))}
            <p style={{ opacity: 0.7 }}>People don't always tell the truth about their votes.</p>
        </div>
    );
}

// How much of a target the player is, and why.
export function ThreatMeter(props: { controller: PlayerModeController; actorId: number }) {
    const t = props.controller.threatOf(props.actorId);
    return (
        <div className="bbb-card-box">
            <div className="bbb-card-title">
                🎯 Threat level: {t.emoji} {t.label}
            </div>
            <p>
                {t.reasons.length > 0 ? `The house sees: ${t.reasons.join(", ")}.` : "Nobody's worried about you. Yet."}
                {t.rank < 2 ? " Big threats get nominated, and voted out, especially late in the game." : ""}
            </p>
        </div>
    );
}

// Being in too many alliances gets you exposed.
export function AllianceCount(props: { controller: PlayerModeController; actorId: number }) {
    const n = props.controller.alliancesOf(props.actorId).length;
    if (n < 2) return null;
    return (
        <div className="bbb-card-box">
            <div className="bbb-card-title">🕸️ You're in {n} alliances</div>
            <p>
                {n >= 3
                    ? "That's a lot of sides to play. The more alliances you're in, the likelier the house figures it out."
                    : "Careful: one more and people may start to notice you're playing every side."}
            </p>
        </div>
    );
}

// Alliances the player has overheard: who's in them, and who they're after.
export function Overheard(props: { controller: PlayerModeController; actorId: number }) {
    const { controller, actorId } = props;
    const gs = controller.gameState;
    const known = controller
        .overheardBy(actorId)
        .map((id) => controller.book.alliances.find((a) => a.id === id))
        .filter((a) => a && aliveMembers(gs, a).length >= 2 && !a.memberIds.includes(actorId));
    if (known.length === 0) return null;
    return (
        <div className="bbb-card-box">
            <div className="bbb-card-title">👂 Alliances you've overheard</div>
            {known.map((a) => {
                const target = a!.target !== undefined && a!.targetWeek === gs.phase ? controller.player(a!.target) : null;
                return (
                    <p key={a!.id}>
                        <b>{a!.name}</b>: {aliveMembers(gs, a!).map((m) => m.name).join(", ")}
                        {target && !target.isEvicted ? ` · after ${target.id === actorId ? "YOU" : target.name}` : ""}
                    </p>
                );
            })}
        </div>
    );
}

// A house event this social time (cooking night, movie night...): go or not.
export function HouseEventCard(props: { controller: PlayerModeController; actorId: number }) {
    const { controller, actorId } = props;
    const [, rerender] = React.useState(0);
    const e = controller.houseEventNow();
    if (!e) return null;
    const ev = INTEREST_EVENTS[e.id];
    const going = e.joined[actorId];
    const choose = (join: boolean) => whenDone(controller.joinHouseEvent(join), () => rerender((n) => n + 1));
    return (
        <div className="bbb-card-box">
            <div className="bbb-card-title">
                {ev.emoji} Tonight: {ev.name}
            </div>
            <p>{ev.pitch}</p>
            <p>
                <button type="button" className={`button is-small ${going === true ? "is-success" : "is-light"}`} onClick={() => choose(true)}>
                    {going === true ? "✅ You're going" : "I'm in"}
                </button>{" "}
                <button type="button" className={`button is-small ${going === false ? "is-dark" : "is-light"}`} onClick={() => choose(false)}>
                    {going === false ? "Skipping it" : "Skip it"}
                </button>
            </p>
            <Subtle>People who love it will warm to whoever shows up. You'll see who's into it, and who isn't.</Subtle>
        </div>
    );
}

// Bots' conversations the player overheard since their last social time (see houseConversations).
export function OverheardTalk(props: { controller: PlayerModeController; actorId: number }) {
    const { controller, actorId } = props;
    const talks = controller.overheardTalk(actorId);
    if (talks.length === 0) return null;
    const name = (id: number) => (id === actorId ? "you" : controller.player(id).name);
    return (
        <div className="bbb-card-box bbb-house-talk">
            <div className="bbb-card-title">👂 Conversations you overheard</div>
            {talks.map((t, i) => (
                <div key={i} className="bbb-house-talk-item">
                    <Subtle>
                        {name(t.aId)} and {name(t.bId)}
                        {t.aboutId === actorId ? ", talking about you" : ""}
                        {t.kind === "rumour" ? " (a rumour)" : ""}
                    </Subtle>
                    {t.lines.map((l, j) => (
                        <p key={j}>
                            <b>{controller.player(l.fromId).name}:</b> "{l.text}"
                        </p>
                    ))}
                </div>
            ))}
        </div>
    );
}

// Jury management: what you did to each juror. You know what you did; you don't know how much each of them
// cares, or what they've heard from each other in the jury house.
export function JuryWatch(props: { controller: PlayerModeController; actorId: number }) {
    const rows = props.controller.juryView(props.actorId).map((r) => ({
        ...r,
        reasons: r.reasons.filter((reason) => !reason.startsWith("(heard from")),
    }));
    if (rows.length === 0) return null;
    return (
        <div className="bbb-card-box">
            <div className="bbb-card-title">🧑‍⚖️ The jury so far</div>
            {rows.map((r) => (
                <p key={r.juror.id}>
                    <b>{r.juror.name}</b>:{" "}
                    {r.reasons.length === 0
                        ? "nothing personal, as far as you know"
                        : r.reasons.slice(0, 3).join("; ")}
                </p>
            ))}
        </div>
    );
}

// The secret power this player holds, if any. Only they can see it.
export function PowerCard(props: { controller: PlayerModeController; actorId: number }) {
    const power = props.controller.heldPower(props.actorId);
    if (!power) return null;
    return (
        <div className="bbb-card-box bbb-power">
            <div className="bbb-card-title">
                🤫 Your secret power: {power.emoji} {power.name}
            </div>
            <p>{power.howTo}</p>
            <p style={{ opacity: 0.7 }}>Nobody else knows you have it. When the moment comes, you'll be asked.</p>
        </div>
    );
}

// The diary room, in your own words: one entry a week (change it until the week's over). It goes in the diary
// room, the season's recap and its story, in place of what the cameras would have had you say.
export function OwnDiaryCard(props: { controller: PlayerModeController; actorId: number }) {
    const { controller, actorId } = props;
    const saved = controller.ownDiary(actorId);
    const [text, setText] = React.useState(saved);
    const [open, setOpen] = React.useState(false);
    const [done, setDone] = React.useState(false);
    const max = OWN_DIARY_MAX;
    if (!open)
        return (
            <div className="bbb-card-box bbb-own-diary">
                <div className="bbb-card-title">📔 Diary room</div>
                {saved ? <p>“{saved}”</p> : <Subtle>{controller.diaryPrompt(actorId)}</Subtle>}
                <button type="button" className="button is-small is-light" onClick={() => setOpen(true)}>
                    {saved ? "✏️ Change it" : "🎙️ Talk to the cameras"}
                </button>
            </div>
        );
    return (
        <div className="bbb-card-box bbb-own-diary">
            <div className="bbb-card-title">📔 Diary room</div>
            <Subtle>{controller.diaryPrompt(actorId)}</Subtle>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    controller.writeOwnDiary(text);
                    setDone(true);
                    setOpen(false);
                }}
            >
                <textarea
                    className="textarea"
                    rows={3}
                    maxLength={max}
                    aria-label="Your diary room entry"
                    placeholder="Say it to the cameras…"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                />
                <div className="bbb-own-diary-row">
                    <small className="bbb-subtle">
                        {text.length} / {max} · it goes in this week's diary room and the season's story
                    </small>
                    <button type="submit" className="button is-small is-warning">
                        {done || saved ? "Save" : "Say it"}
                    </button>
                </div>
            </form>
        </div>
    );
}
