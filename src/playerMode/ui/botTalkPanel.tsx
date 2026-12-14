import React from "react";
import { nonEvictedHouseguests } from "../../model";
import { PlayerModeController, Step } from "../playerModeController";
import { POWER_QUESTION, TALK_MAX_LENGTH, TALK_SUGGESTIONS } from "../social/botTalk";
import { HOLDABLE } from "../social/powers";
import { INTEREST_QUESTIONS, interestName } from "../social/interests";
import { RUMOURS } from "../social/drama";
import { titlesWon, PITCH_REASONS, PitchReason, reasonLine } from "../social/pitch";
import { hasFinal2 } from "../social/promises";
import { SocialAction, SocialOutcome } from "../social/socialActions";
import { HOH } from "../terms";
import { nomsSetStep } from "../week";
import { Face, Grid, Subtle, whenDone } from "./common";

// What you're in the middle of picking for an action (who to pitch, which rumour...).
type Picker =
    | { kind: "pitch"; only?: number[]; bus?: boolean }
    | { kind: "reason"; targetId: number; bus?: boolean }
    | { kind: "rumour" }
    | { kind: "rumourKind"; targetId: number }
    | { kind: "tell"; what: "tellVote" | "tellTarget" }
    | { kind: "final3" }
    | { kind: "interest" };

const chip = (kind: string) => `button is-small is-${kind}`;

// Talking to a houseguest, on the social screen: whatever they came to tell you, everything you can do with
// them (a deal, a pitch, a rumour... each uses up a social action, like it says), quick questions, and your own
// words. Questions and small talk are free.
export function BotTalkPanel(props: {
    controller: PlayerModeController;
    botId: number;
    onOutcome: (o: SocialOutcome | null) => void;
}) {
    const { controller, botId } = props;
    const me = controller.socialViewer;
    const bot = controller.player(botId);
    const [text, setText] = React.useState("");
    const [picker, setPicker] = React.useState<Picker | null>(null);
    const [, rerender] = React.useState(0);
    const end = React.useRef<HTMLDivElement>(null);
    const lines = controller.talkWith(me.id, botId);
    const approaches = controller
        .approachesFor(me.id)
        .map((a, index) => ({ a, index }))
        .filter((x) => x.a.fromId === botId);
    React.useEffect(() => {
        if (end.current && end.current.scrollIntoView) end.current.scrollIntoView({ block: "nearest" });
    }, [lines.length, approaches.length]);

    const gs = controller.gameState;
    const actionsLeft = controller.actionsOf(me.id);
    const everyoneElse = nonEvictedHouseguests(gs).filter((hg) => hg.id !== me.id);
    const others = everyoneElse.filter((hg) => hg.id !== botId);
    const hohId = controller.publicHohId(me.id); // a secret HoH stays secret
    const nomineeIds = (controller.state.week.nomineeIds || []).filter(
        (id) => !controller.player(id).isEvicted,
    );
    const step = controller.state.step;
    const campaign = step === Step.SocialCampaign;
    const nomsSet =
        nomineeIds.length > 0 && nomsSetStep(step);
    // before the Veto Ceremony, the nominees and the HoH make their case to the veto holder
    const vetoCase =
        step === Step.SocialVeto &&
        botId === controller.state.week.povId &&
        !nomineeIds.includes(botId) &&
        (nomineeIds.includes(me.id) || me.id === hohId);
    const iAmNominee = nomineeIds.includes(me.id);
    const iAmHoh = me.id === hohId;
    // once the house knows somebody got a secret power, you can ask who
    const powerOut = controller.powers.slots.some((sl) => HOLDABLE.includes(sl.id) && sl.holderId !== undefined && !sl.used);
    // turned down by the veto holder: one chance to sweeten it
    const week = controller.state.week;
    const canSweeten =
        step === Step.SocialVeto &&
        botId === week.povId &&
        (week.vetoCases || {})[me.id] === false &&
        !(week.vetoOffers || {})[me.id];
    // anyone else can ask the veto holder to use it on one of the nominees
    const vetoFor =
        step === Step.SocialVeto && botId === controller.state.week.povId && !nomineeIds.includes(botId) && !iAmNominee && !iAmHoh
            ? nomineeIds
            : [];
    const botVotes = botId !== hohId && !nomineeIds.includes(botId);
    const otherNoms = nomineeIds.filter((id) => id !== me.id);
    // (only alliances that agreed to bring them in: see the alliance meeting)
    // (and none at all for an ally: you're already together)
    const allied = controller.allyIds(me.id).includes(botId);
    const joinable = allied ? [] : controller.alliancesOf(me.id).filter((a) => !a.memberIds.includes(botId) && controller.inviteAgreed(a.id, botId));
    const name = (id: number) => controller.player(id).name;
    const throwRole = controller.throwRole(); // a comp coming up that they could throw for you
    const myPower = controller.heldPower(me.id); // your secret power: you can tell them which it is
    // talking takes an action (once a block); then say all you want, for as long as they'll listen
    const started = controller.talkStarted(me.id, botId);
    const over = controller.talkOver(me.id, botId); // they ended it: nothing more to say this block
    const canTalk = !over && (started || actionsLeft > 0);

    const done = (result: { outcome?: SocialOutcome } | null) => {
        if (result && result.outcome) props.onOutcome(result.outcome);
        rerender((n) => n + 1);
    };
    const send = (message: string) => {
        if (!message.trim()) return;
        setText("");
        whenDone(controller.talkToBot(botId, message), done);
    };
    // an action from the menu: said in your words, done as picked
    const doAction = (said: string, action: SocialAction) => {
        setPicker(null);
        whenDone(controller.talkToBot(botId, said, action), done);
    };
    const pitch = (targetId: number, reason: PitchReason, bus?: boolean) =>
        doAction(
            `${bus ? `Vote out ${name(targetId)}, not me.` : `We should go after ${name(targetId)}.`} ${reasonLine(reason, name(targetId), titlesWon(controller.player(targetId)))}`,
            { kind: "pitch", botId, targetId, reason },
        );
    const answer = (index: number, accept: boolean, trade?: "safety" | "final2") =>
        whenDone(controller.respondApproach(index, accept, trade), (o) => done(o ? { outcome: o } : null));
    const sides = (index: number, side: "a" | "b" | null) =>
        whenDone(controller.respondSides(index, side), (o) => done(o ? { outcome: o } : null));

    const faces = (
        people: { id: number; name: string; imageURL: string }[],
        onPick: (id: number) => void,
    ) => (
        <Grid>
            {people.map((hg) => (
                <Face key={hg.id} hg={hg} small={true} onClick={() => onPick(hg.id)} />
            ))}
        </Grid>
    );

    let menu: React.ReactNode;
    if (picker && picker.kind === "pitch") {
        const pool = others.filter((hg) => !picker.only || picker.only.includes(hg.id));
        menu = (
            <>
                <Subtle>
                    {picker.bus
                        ? "Who do you throw under the bus?"
                        : `Who do you want to turn ${bot.name} against?`}
                </Subtle>
                {faces(pool, (id) => setPicker({ kind: "reason", targetId: id, bus: picker.bus }))}
            </>
        );
    } else if (picker && picker.kind === "reason") {
        menu = (
            <>
                <Subtle>
                    Why should {bot.name} go after {name(picker.targetId)}? Pick an argument {bot.name} will
                    believe.
                </Subtle>
                <div className="bbb-talk-chips">
                    {PITCH_REASONS.map((r) => (
                        <button
                            key={r.id}
                            type="button"
                            className={chip("warning")}
                            onClick={() => pitch(picker.targetId, r.id, picker.bus)}
                        >
                            {r.label}
                        </button>
                    ))}
                </div>
            </>
        );
    } else if (picker && picker.kind === "interest") {
        const mine = controller.interestsOf(me.id);
        menu = (
            <>
                <Subtle>
                    Tell {bot.name} what you're into. Something in common brings you closer. It doesn't have to be
                    true: type it yourself. But say opposite things to people who talk, and they'll work it out.
                </Subtle>
                <div className="bbb-talk-chips">
                    {mine.likes.map((id) => (
                        <button key={`l-${id}`} type="button" className={chip("success")} onClick={() => {
                                setPicker(null);
                                send(`I love ${interestName(id)}.`);
                            }}>
                            💚 {interestName(id)}
                        </button>
                    ))}
                    {mine.dislikes.map((id) => (
                        <button key={`d-${id}`} type="button" className={chip("danger")} onClick={() => {
                                setPicker(null);
                                send(`I can't stand ${interestName(id)}.`);
                            }}>
                            💔 {interestName(id)}
                        </button>
                    ))}
                </div>
            </>
        );
    } else if (picker && picker.kind === "rumour") {
        menu = (
            <>
                <Subtle>
                    Who do you want {bot.name} to hear a rumour about? It doesn't have to be true, but if it
                    isn't, it may come back to you.
                </Subtle>
                {faces(others, (id) => setPicker({ kind: "rumourKind", targetId: id }))}
            </>
        );
    } else if (picker && picker.kind === "rumourKind") {
        const about = name(picker.targetId);
        menu = (
            <>
                <Subtle>
                    What do you tell {bot.name} about {about}?
                </Subtle>
                <div className="bbb-talk-chips">
                    {RUMOURS.map((r) => (
                        <button
                            key={r.id}
                            type="button"
                            className={chip("warning")}
                            onClick={() =>
                                doAction(r.line(about), {
                                    kind: "rumour",
                                    botId,
                                    targetId: picker.targetId,
                                    rumour: r.id,
                                })
                            }
                        >
                            {r.label}
                        </button>
                    ))}
                </div>
            </>
        );
    } else if (picker && picker.kind === "final3") {
        const pool = others.filter((hg) => controller.pactPartners(hg.id).length === 0);
        menu = (
            <>
                <Subtle>
                    You, {bot.name}, and who? All three of you promise not to put each other up next week. Both of them have to want it.
                </Subtle>
                {faces(pool, (id) => doAction(`You, me and ${name(id)}: final three. Deal?`, { kind: "final3", botId, targetId: id }))}
            </>
        );
    } else if (picker && picker.kind === "tell") {
        const vote = picker.what === "tellVote";
        const pool = vote
            ? nomineeIds.filter((id) => id !== botId).map((id) => controller.player(id))
            : others;
        menu = (
            <>
                <Subtle>
                    {vote
                        ? `Who do you tell ${bot.name} you're voting to evict?`
                        : `Who do you tell ${bot.name} is your real target?`}{" "}
                    It doesn't have to be true, but tell different people different things and they may
                    compare notes.
                    {vote && nomineeIds.includes(botId)
                        ? ` ${bot.name} is on the block: telling them you'll vote the other way is a promise.`
                        : ""}
                </Subtle>
                {faces(pool, (id) =>
                    doAction(
                        vote ? `I'm voting to evict ${name(id)}.` : `Between us, my target is ${name(id)}.`,
                        { kind: picker.what, botId, targetId: id },
                    ),
                )}
            </>
        );
    } else if (canTalk) {
        const meeting =
            actionsLeft >= (started ? 1 : 2) && !(controller.state.week.meetingBy || []).includes(me.id);
        menu = (
            <div className="bbb-talk-chips" aria-label="Actions">
                <button
                    type="button"
                    className={chip("danger")}
                    onClick={() =>
                        doAction("Is it just me, or is there something between us? 😏", {
                            kind: "flirt",
                            botId,
                        })
                    }
                >
                    💕 Flirt
                </button>
                <button
                    type="button"
                    className={chip("danger")}
                    onClick={() =>
                        doAction("We need to talk. I don't like how you've been playing me.", {
                            kind: "confront",
                            botId,
                        })
                    }
                >
                    🔥 Confront
                </button>
                {meeting && (
                    <button
                        type="button"
                        className={chip("danger")}
                        onClick={() =>
                            doAction(`House meeting! Everyone needs to hear about ${bot.name}.`, {
                                kind: "meeting",
                                botId,
                            })
                        }
                    >
                        📣 House meeting ({started ? "1 more action" : "2 actions"})
                    </button>
                )}
                {everyoneElse.length >= 3 && !hasFinal2(controller.ledger, me.id, botId) && (
                    <button
                        type="button"
                        className={chip("success")}
                        onClick={() => doAction("You and me, final two. Deal?", { kind: "final2", botId })}
                    >
                        🏁 Final two deal
                    </button>
                )}
                {controller.endgameOpen() && everyoneElse.length >= 3 && controller.pactPartners(me.id).length === 0 && controller.pactPartners(botId).length === 0 && (
                    <button type="button" className={chip("success")} onClick={() => setPicker({ kind: "final3" })}>
                        🔺 Final three pact
                    </button>
                )}
                {controller.endgameOpen() && !controller.madeCaseTo(me.id, botId) && (
                    <button
                        type="button"
                        className={chip("info")}
                        title="If they end up on the jury, they'll remember it. It lands with people who like and believe you."
                        onClick={() => doAction("If it's me at the end, here's why I deserve your vote.", { kind: "juryCase", botId })}
                    >
                        ⚖️ Make your case for the jury
                    </button>
                )}
                {vetoCase && (
                    <button
                        type="button"
                        className={chip("success")}
                        onClick={() =>
                            doAction(
                                iAmNominee
                                    ? "You've got the veto. Please, use it on me."
                                    : "Keep the nominations the same, okay? Don't use the veto.",
                                { kind: "vetoCase", botId },
                            )
                        }
                    >
                        🏅 {iAmNominee ? "Ask them to use the veto on you" : "Ask them not to use the veto"}
                    </button>
                )}
                {vetoFor.map((id) => (
                    <button
                        key={`veto-${id}`}
                        type="button"
                        className={chip("success")}
                        onClick={() => doAction(`You've got the veto. Use it on ${name(id)}.`, { kind: "vetoCase", botId, targetId: id })}
                    >
                        🏅 Ask them to use the veto on {name(id)}
                    </button>
                ))}
                {vetoFor.length > 0 && (
                    <button
                        type="button"
                        className={chip("success")}
                        onClick={() => doAction("Keep the nominations the same, okay? Don't use the veto.", { kind: "vetoCase", botId, keep: true })}
                    >
                        🏅 Ask them not to use the veto
                    </button>
                )}
                {canSweeten && !iAmHoh && (
                    <button
                        type="button"
                        className={chip("info")}
                        title="Sweeten your ask: if you win HoH next week, they're safe. Break it, and they'll know."
                        onClick={() => doAction("What if I keep you safe next week, if I win HoH?", { kind: "vetoCase", botId, offer: "safety" })}
                    >
                        🛡️ Offer safety next week for it
                    </button>
                )}
                {canSweeten && !hasFinal2(controller.ledger, me.id, botId) && (
                    <button
                        type="button"
                        className={chip("info")}
                        title="Sweeten your ask: the two of you, to the end. Break it, and they'll know."
                        onClick={() => doAction("What if I take you to the final two?", { kind: "vetoCase", botId, offer: "final2" })}
                    >
                        🤝 Offer a final two for it
                    </button>
                )}
                {myPower && !controller.knownPower(botId, me.id) && (
                    <button
                        type="button"
                        className={chip("warning")}
                        title="They'll know which power you hold, and can ask you to use it for them. Will they keep it to themselves?"
                        onClick={() => doAction(`Can you keep a secret? I've got the ${myPower.name}.`, { kind: "tellPower", botId })}
                    >
                        🤫 Tell them you hold the {myPower.emoji} {myPower.name}
                    </button>
                )}
                {throwRole && !(throwRole === "veto" && nomineeIds.includes(botId)) && controller.canAskToThrow(me.id, botId, throwRole) && (
                    <button
                        type="button"
                        className={chip("success")}
                        onClick={() =>
                            doAction(
                                throwRole === "hoh"
                                    ? "Could you throw the HoH comp for me? I'd owe you one."
                                    : "If you play in the veto, could you throw it for me? I'd owe you one.",
                                { kind: "throwAsk", botId }
                            )
                        }
                    >
                        🏳️ Ask them to throw the {throwRole === "hoh" ? "HoH comp" : "veto"} for you
                    </button>
                )}
                {campaign &&
                    !iAmNominee &&
                    botVotes &&
                    nomineeIds.length >= 2 &&
                    nomineeIds.map((id) => (
                        <button
                            key={`ask-${id}`}
                            type="button"
                            className={chip("warning")}
                            onClick={() => doAction(`I'm voting out ${name(id)}. Will you vote with me?`, { kind: "voteAsk", botId, targetId: id })}
                        >
                            🗳️ Ask them to vote out {name(id)}
                        </button>
                    ))}
                {campaign && iAmNominee && botVotes && (
                    <>
                        <button
                            type="button"
                            className={chip("success")}
                            onClick={() =>
                                doAction(`Keep me this week, and you're safe if I win ${HOH}.`, {
                                    kind: "voteDeal",
                                    botId,
                                })
                            }
                        >
                            🤝 Vote deal
                        </button>
                        <button
                            type="button"
                            className={chip("info")}
                            onClick={() =>
                                doAction("Please... I really need your vote this week.", {
                                    kind: "pity",
                                    botId,
                                })
                            }
                        >
                            🥺 Pity pitch
                        </button>
                        {otherNoms.length > 0 && (
                            <button
                                type="button"
                                className={chip("warning")}
                                onClick={() =>
                                    otherNoms.length === 1
                                        ? setPicker({ kind: "reason", targetId: otherNoms[0], bus: true })
                                        : setPicker({ kind: "pitch", only: otherNoms, bus: true })
                                }
                            >
                                🚌 Under the bus
                            </button>
                        )}
                    </>
                )}
            </div>
        );
    } else
        menu = over ? (
            <Subtle>{bot.name} has had enough talking for now. Try again next social time.</Subtle>
        ) : (
            <Subtle>You're out of actions: talking to {bot.name} will have to wait until next time.</Subtle>
        );

    return (
        <div className="bbb-talk">
            <div className="bbb-chat-thread">
                {!started && canTalk && (
                    <div className="bbb-chat-system">
                        Talking to {bot.name} uses 1 action. Then say all you want, for as long as they'll
                        listen: questions, deals, alliances, pitches, rumours. Pick something below, or say it
                        yourself (short, and about the game).
                    </div>
                )}
                {lines.map((l, i) =>
                    l.who === "note" ? (
                        <div key={i} className="bbb-chat-system">
                            {l.text}
                        </div>
                    ) : (
                        <div key={i} className={`bbb-chat-msg${l.who === "me" ? " is-mine" : ""}`}>
                            {l.text}
                        </div>
                    ),
                )}
                {approaches.map(({ a, index }) => (
                    <div key={`${a.kind}-${index}`} className="bbb-chat-approach">
                        <div className="bbb-chat-msg">{controller.approachText(a)}</div>
                        <div className="bbb-talk-chips">
                            {a.kind === "chat" ? (
                                <button
                                    type="button"
                                    className={chip("light")}
                                    onClick={() => answer(index, true)}
                                >
                                    OK
                                </button>
                            ) : a.kind === "sides" ? (
                                <>
                                    <button
                                        type="button"
                                        className={chip("warning")}
                                        onClick={() => sides(index, "a")}
                                    >
                                        {bot.name}
                                    </button>
                                    <button
                                        type="button"
                                        className={chip("warning")}
                                        onClick={() => sides(index, "b")}
                                    >
                                        {name(a.otherId)}
                                    </button>
                                    <button
                                        type="button"
                                        className={chip("light")}
                                        onClick={() => sides(index, null)}
                                    >
                                        Stay out of it
                                    </button>
                                </>
                            ) : (
                                <>
                                    <button
                                        type="button"
                                        className={chip("success")}
                                        onClick={() => answer(index, true)}
                                    >
                                        {a.kind === "pitch"
                                            ? "I'm in"
                                            : a.kind === "final2"
                                              ? "🏁 Deal"
                                              : a.kind === "votePlea"
                                                ? "🗳️ You have my vote"
                                                : a.kind === "vetoPlea"
                                                ? "🏅 I'll use it on you"
                                                : a.kind === "vetoKeep"
                                                ? "👍 They'll stay the same"
                                                : a.kind === "throwAsk"
                                                ? "🏳️ I'll throw it"
                                                : a.kind === "powerAsk"
                                                ? "🤫 Yes, it's me"
                                                : a.kind === "powerUse"
                                                ? "🤫 I'll use it for you"
                                                : "🤝 Accept"}
                                    </button>
                                    <button
                                        type="button"
                                        className={chip("light")}
                                        onClick={() => answer(index, false)}
                                    >
                                        {a.kind === "pitch"
                                            ? "Not so sure"
                                            : a.kind === "final2"
                                              ? "Not yet"
                                              : a.kind === "votePlea" || a.kind === "vetoPlea" || a.kind === "vetoKeep" || a.kind === "powerUse"
                                                ? "Can't promise"
                                                : a.kind === "throwAsk"
                                                ? "Playing to win"
                                                : a.kind === "powerAsk"
                                                ? "Not me"
                                                : "Decline"}
                                    </button>
                                    {a.kind === "vetoPlea" && (
                                        <button
                                            type="button"
                                            className={chip("info")}
                                            title={`What's in it for you? If ${bot.name} says no, there's no deal, and you can do as you please.`}
                                            onClick={() => answer(index, true, "safety")}
                                        >
                                            🛡️ If I'm safe next week
                                        </button>
                                    )}
                                    {(a.kind === "vetoPlea" || a.kind === "vetoKeep") && !hasFinal2(controller.ledger, me.id, bot.id) && (
                                        <button
                                            type="button"
                                            className={chip("info")}
                                            title={`What's in it for you? If ${bot.name} says no, there's no deal, and you can do as you please.`}
                                            onClick={() => answer(index, true, "final2")}
                                        >
                                            🤝 For a final two
                                        </button>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                ))}
                <div ref={end} />
            </div>
            <div className="bbb-talk-menu">
                {menu}
                {picker && (
                    <button type="button" className={chip("light")} onClick={() => setPicker(null)}>
                        Cancel
                    </button>
                )}
            </div>
            {canTalk && (
                <div className="bbb-talk-chips" aria-label="Questions">
                    {[...TALK_SUGGESTIONS, ...(powerOut ? [POWER_QUESTION] : []), ...joinable.map((a) => `Want to join ${a.name}?`)].map((t) => (
                        <button key={t} type="button" className={chip(/alliance|join/i.test(t) ? "warning" : "light")} onClick={() => send(t)}>
                            {t}
                        </button>
                    ))}
                    {INTEREST_QUESTIONS.map((t) => (
                        <button key={t} type="button" className={chip("light")} onClick={() => send(t)}>
                            {t}
                        </button>
                    ))}
                    <button type="button" className={chip("light")} onClick={() => setPicker({ kind: "interest" })}>
                        💬 Tell them what you're into
                    </button>
                    {/* these need a who: pick them next */}
                    <button type="button" className={chip("light")} onClick={() => setPicker({ kind: "pitch" })}>
                        🗡️ Pitch a target
                    </button>
                    <button type="button" className={chip("light")} onClick={() => setPicker({ kind: "rumour" })}>
                        🗯️ Start a rumour
                    </button>
                    {nomsSet && !iAmHoh && !iAmNominee && (
                        <button
                            type="button"
                            className={chip("light")}
                            onClick={() => setPicker({ kind: "tell", what: "tellVote" })}
                        >
                            🗣️ Tell them my vote
                        </button>
                    )}
                    {nomsSet && iAmHoh && (
                        <button
                            type="button"
                            className={chip("light")}
                            onClick={() => setPicker({ kind: "tell", what: "tellTarget" })}
                        >
                            🎯 Tell them the target
                        </button>
                    )}
                </div>
            )}
            {canTalk && (
                <form
                    className="bbb-chat-form"
                    onSubmit={(e) => {
                        e.preventDefault();
                        send(text);
                    }}
                >
                    <input
                        type="text"
                        value={text}
                        maxLength={TALK_MAX_LENGTH}
                        placeholder={`Say something to ${bot.name}…`}
                        aria-label={`Message to ${bot.name}`}
                        onChange={(e) => setText(e.target.value)}
                    />
                    {text.length > TALK_MAX_LENGTH - 30 && (
                        <span className="bbb-talk-count">{TALK_MAX_LENGTH - text.length}</span>
                    )}
                    <button type="submit" className="button is-small is-warning" disabled={!text.trim()}>
                        Send
                    </button>
                </form>
            )}
        </div>
    );
}
