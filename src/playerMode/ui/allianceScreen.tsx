import React from "react";
import { nonEvictedHouseguests } from "../../model";
import { PlayerModeController, Step } from "../playerModeController";
import { sessionFor } from "../net/netSession";
import { TextsBanner } from "./playerChat";
import { Alliance, aliveMembers, botBackup, botSuggestion, chemistryLabel, getAlliance, meetingSplit, positionsOf } from "../social/alliances";
import { BigButton, Face, Grid, Panel, Subtle, Title, whenDone } from "./common";
import { ALLIANCE_CHAT_MAX, ALLIANCE_SUGGESTIONS } from "../social/allianceChat";

interface AllianceScreenProps {
    controller: PlayerModeController;
    blockName: string;
}

type Tab = "target" | "backstab" | "merge" | "leave";

// The alliance didn't agree: talk it out. Argue for a target (maybe win people over), or go along with it.
function TalkItOut(props: { controller: PlayerModeController; alliance: Alliance; onDone: (lines: string[]) => void }) {
    const { controller, alliance: a } = props;
    const gs = controller.gameState;
    const me = controller.socialViewer;
    const sides = positionsOf(gs, a);
    const name = (id: number) => (id === me.id ? "you" : controller.player(id).name);
    return (
        <div className="bbb-talk">
            <div className="bbb-card-title">💬 Not everyone agrees. Talk it out?</div>
            {sides.map((side) => (
                <p key={side.targetId}>
                    🎯 <b>{controller.player(side.targetId).name}</b>
                    {side.targetId === a.target ? " (the pick)" : ""}: {side.memberIds.map(name).join(", ")}
                </p>
            ))}
            <Subtle>Argue your case: allies who like you (and a high Persuasion) are easier to win over. Push too hard and it grates.</Subtle>
            <div>
                {sides
                    .filter((side) => side.targetId !== me.id)
                    .map((side) => (
                        <button
                            key={side.targetId}
                            type="button"
                            className="button is-warning is-small"
                            style={{ margin: 4 }}
                            onClick={() => whenDone(controller.allianceDiscuss(a.id, { kind: "argue", targetId: side.targetId }), props.onDone)}
                        >
                            Argue for {controller.player(side.targetId).name}
                        </button>
                    ))}
                {a.target !== undefined && a.target !== me.id && (
                    <button
                        type="button"
                        className="button is-light is-small"
                        style={{ margin: 4 }}
                        onClick={() => whenDone(controller.allianceDiscuss(a.id, { kind: "concede" }), props.onDone)}
                    >
                        Go along with {controller.player(a.target).name}
                    </button>
                )}
            </div>
        </div>
    );
}

// The alliance's group chat: free, so talk all you like. The bots weigh in, and talk among themselves.
function AllianceChatBox(props: { controller: PlayerModeController; alliance: Alliance }) {
    const { controller, alliance: a } = props;
    const me = controller.socialViewer;
    const [text, setText] = React.useState("");
    const [, rerender] = React.useState(0);
    const thread = React.useRef<HTMLDivElement>(null);
    const lines = controller.allianceChatLines(a.id);
    React.useEffect(() => {
        whenDone(controller.allianceChat(a.id, ""), () => rerender((n) => n + 1));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [a.id]);
    React.useEffect(() => {
        if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
    }, [lines.length]);
    const send = (message: string) => {
        if (!message.trim()) return;
        setText("");
        whenDone(controller.allianceChat(a.id, message), () => rerender((n) => n + 1));
    };
    return (
        <div className="bbb-talk bbb-alliance-chat">
            <div className="bbb-chat-thread" ref={thread}>
                {lines.length === 0 && <div className="bbb-chat-system">The {a.name} chat. Talk as much as you like: it's free.</div>}
                {lines.map((l, i) =>
                    l.fromId < 0 ? (
                        <div key={i} className="bbb-chat-system">
                            {l.text}
                        </div>
                    ) : (
                        <div key={i} className={`bbb-chat-msg${l.fromId === me.id ? " is-mine" : ""}`}>
                            {l.fromId !== me.id && <b>{controller.player(l.fromId).name}: </b>}
                            {l.text}
                        </div>
                    )
                )}
            </div>
            <div className="bbb-talk-chips" aria-label="Questions">
                {ALLIANCE_SUGGESTIONS.map((q) => (
                    <button key={q} type="button" className="button is-small is-light" onClick={() => send(q)}>
                        {q}
                    </button>
                ))}
            </div>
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
                    maxLength={ALLIANCE_CHAT_MAX}
                    placeholder={`Message ${a.name}…`}
                    aria-label={`Message to ${a.name}`}
                    onChange={(e) => setText(e.target.value)}
                />
                <button type="submit" className="button is-small is-warning" disabled={!text.trim()}>
                    Send
                </button>
            </form>
        </div>
    );
}

function AllianceCard(props: { controller: PlayerModeController; alliance: Alliance; onChange: () => void }) {
    const { controller, alliance: a } = props;
    const gs = controller.gameState;
    const me = controller.socialViewer;
    const [result, setResult] = React.useState<string[] | null>(null);
    const [picked, setPicked] = React.useState<number | null>(null);
    const [backup, setBackup] = React.useState<number | null>(null); // plan B
    const [renaming, setRenaming] = React.useState(false);
    const [name, setName] = React.useState(a.name);
    const [panel, setPanel] = React.useState<Tab>("target");
    const [leakTo, setLeakTo] = React.useState<number | null>(null);
    const [gone, setGone] = React.useState(false);
    const [mergeResult, setMergeResult] = React.useState<string[] | null>(null);

    const members = aliveMembers(gs, a);
    const outsiders = nonEvictedHouseguests(gs).filter((hg) => !a.memberIds.includes(hg.id));
    // after the veto, the target has to be on the block, and not one of your own: turning on an ally is done in private
    const block = controller.targetBlock();
    const exclude = controller.targetExclude(); // the new HoH can't be nominated
    const targetOptions = block
        ? block.filter((id) => id !== me.id && !a.memberIds.includes(id)).map((id) => controller.player(id))
        : outsiders.filter((hg) => !exclude.includes(hg.id));
    const chem = chemistryLabel(a.chemistry);
    const myPick = a.suggestions[me.id];

    const opinions = members
        .filter((m) => m.id !== me.id)
        .map((m) => {
            const pick = controller.isHuman(m) ? a.suggestions[m.id] : botSuggestion(gs, a, m.id, block, exclude);
            const plan = !controller.planBWeek
                ? null
                : controller.isHuman(m)
                ? (a.backupSuggestions || {})[m.id]
                : pick === null
                ? null
                : botBackup(gs, a, m.id, pick, block, exclude);
            return { m, pick: pick === undefined ? undefined : pick, plan };
        });

    // merged into another alliance (on request, or because the members ended up the same)
    if (!gone && !getAlliance(controller.book, a.id)) {
        return (
            <div className="bbb-card-box">
                <div className="bbb-card-title">🔗 {a.name}</div>
                <p>{a.name} is part of another of your alliances now.</p>
            </div>
        );
    }
    // the player's other alliances, which they could ask to merge with this one
    const mergeable = controller.book.alliances.filter((o) => o.id !== a.id && o.memberIds.includes(me.id) && a.memberIds.includes(me.id));

    if (gone) {
        return (
            <div className="bbb-card-box">
                <div className="bbb-card-title">{a.name}</div>
                {result && result.map((line, i) => <p key={i}>{line}</p>)}
            </div>
        );
    }

    return (
        <div className="bbb-card-box">
            <div className="bbb-alliance-head">
                {renaming ? (
                    <form
                        className="bbb-inline-form"
                        onSubmit={(e) => {
                            e.preventDefault();
                            controller.renameAlliance(a.id, name);
                            setName(a.name);
                            setRenaming(false);
                        }}
                    >
                        <input className="input" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
                        <button type="submit" className="button is-success">
                            Save
                        </button>
                    </form>
                ) : (
                    <div className="bbb-card-title">
                        🤝 {a.name}{" "}
                        <button type="button" className="button is-small is-light" title="Rename" onClick={() => setRenaming(true)}>
                            ✏️
                        </button>
                    </div>
                )}
                <div className="bbb-chemistry" title={`Chemistry: ${chem.label}`}>
                    <span>
                        {chem.emoji} {chem.label}
                    </span>
                    <div className="bbb-chemistry-bar">
                        <div style={{ width: `${Math.round(a.chemistry * 100)}%` }} />
                    </div>
                </div>
            </div>
            {a.target !== undefined && a.targetWeek === gs.phase && !controller.player(a.target).isEvicted && (
                <Subtle>
                    🎯 Current target: <b>{controller.player(a.target).name}</b>
                    {a.backup !== undefined && controller.planBWeek && !controller.player(a.backup).isEvicted && (
                        <>
                            {" "}
                            · 🔁 Plan B: <b>{controller.player(a.backup).name}</b>
                        </>
                    )}
                </Subtle>
            )}
            <Grid>
                {members.map((m) => (
                    <Face key={m.id} hg={m} small={true} caption={m.id === me.id ? "(you)" : controller.isHuman(m) ? "🎮" : undefined} />
                ))}
            </Grid>
            {!gone && <AllianceChatBox controller={controller} alliance={a} />}
            <div className="bbb-tabs">
                <button type="button" className={`button is-small ${panel === "target" ? "is-primary" : "is-light"}`} onClick={() => setPanel("target")}>
                    🎯 Pick a target
                </button>
                <button type="button" className={`button is-small ${panel === "backstab" ? "is-danger" : "is-light"}`} onClick={() => setPanel("backstab")}>
                    🐍 Backstab
                </button>
                {mergeable.length > 0 && (
                    <button type="button" className={`button is-small ${panel === "merge" ? "is-info" : "is-light"}`} onClick={() => setPanel("merge")}>
                        🔗 Merge
                    </button>
                )}
                <button type="button" className={`button is-small ${panel === "leave" ? "is-dark" : "is-light"}`} onClick={() => setPanel("leave")}>
                    🚪 Leave
                </button>
            </div>
            {panel === "merge" && (
                <div>
                    <Subtle>
                        Bring one of your other alliances into {a.name}: everyone in both becomes one alliance. Bots who'd be getting new
                        allies have to agree, and one no sinks it.
                    </Subtle>
                    {mergeResult && mergeResult.map((line, i) => <p key={i}>{line}</p>)}
                    {mergeable.map((o) => (
                        <button
                            key={o.id}
                            type="button"
                            className="button is-info is-small"
                            style={{ margin: 4 }}
                            onClick={() =>
                                whenDone(controller.mergeAlliances(a.id, o.id), (out) => {
                                    if (out) setMergeResult([out.text]);
                                    props.onChange();
                                })
                            }
                        >
                            🔗 Merge {o.name} into {a.name}
                        </button>
                    ))}
                </div>
            )}
            {panel === "target" &&
                (result ? (
                    <div className="bbb-log">
                        {result.map((line, i) => (
                            <p key={i}>{line}</p>
                        ))}
                        {meetingSplit(gs, a) && a.memberIds.includes(me.id) && (
                            <TalkItOut
                                controller={controller}
                                alliance={a}
                                onDone={(lines) => {
                                    setResult([...result, ...lines]);
                                    props.onChange();
                                }}
                            />
                        )}
                    </div>
                ) : controller.allianceGoesForVeto(a) ? (
                    <Subtle>
                        {(controller.state.week.nomineeIds || []).map((id) => controller.player(id).name).join(" and ")}{" "}
                        {(controller.state.week.nomineeIds || []).length === 1 ? "is" : "are"} on the block, all from {a.name}. No target this week: the
                        alliance is going all out to win the veto and pull one of its own off.
                    </Subtle>
                ) : controller.allianceStandsDown(a) ? (
                    <Subtle>
                        {members.length === 2 ? "You're both" : "Every one of you is"} on the block, so there's nobody for {a.name} to go after.
                        No target this week: it's every member for themselves.
                    </Subtle>
                ) : a.met ? (
                    <Subtle>{a.name} already met this round.</Subtle>
                ) : myPick !== undefined ? (
                    <Subtle>
                        {(() => {
                            const later = controller.allianceWaitingOn(a, me.id).map((id) => controller.player(id).name);
                            return later.length > 0
                                ? `Your pick is in. ${a.name} meets once ${later.join(" and ")} ${later.length === 1 ? "has" : "have"} had their say: you don't need to wait, press Done when you're finished.`
                                : `Your pick is in. ${a.name} meets at the end of social time: press Done when you're finished.`;
                        })()}
                    </Subtle>
                ) : (
                    <div>
                        <div className="bbb-opinions">
                            {opinions.map(({ m, pick, plan }) => (
                                <div key={m.id}>
                                    <b>{m.name}</b>{" "}
                                    {pick === undefined
                                        ? "hasn't weighed in yet."
                                        : pick === null
                                        ? "has no one in mind."
                                        : `wants to go after ${controller.player(pick).name}${
                                              plan !== null && plan !== undefined ? `, with ${controller.player(plan).name} as plan B` : ""
                                          }.`}
                                </div>
                            ))}
                        </div>
                        <Subtle>
                            {block
                                ? `The veto ceremony is over: ${a.name}'s target has to be someone on the block${
                                      block.some((id) => a.memberIds.includes(id) && id !== me.id) ? ", even if that means one of your own" : ""
                                  }.`
                                : `Who should ${a.name} go after?`}{" "}
                            Persuasive members (high Persuasion) have more sway.
                        </Subtle>
                        <Grid>
                            {targetOptions.map((hg) => (
                                <Face
                                    key={hg.id}
                                    hg={hg}
                                    small={true}
                                    selected={picked === hg.id}
                                    onClick={() => {
                                        setPicked(hg.id);
                                        if (backup === hg.id) setBackup(null);
                                    }}
                                />
                            ))}
                        </Grid>
                        {picked !== null && controller.planBWeek && targetOptions.length > 1 && (
                            <>
                                <Subtle>
                                    🔁 Plan B (optional): who {a.name} goes after if {controller.player(picked).name}{" "}
                                    {block ? "wins the Block Breaker" : "comes off the block (a used veto, a Block Breaker)"}.
                                </Subtle>
                                <Grid>
                                    {targetOptions
                                        .filter((hg) => hg.id !== picked)
                                        .map((hg) => (
                                            <Face
                                                key={hg.id}
                                                hg={hg}
                                                small={true}
                                                selected={backup === hg.id}
                                                onClick={() => setBackup(backup === hg.id ? null : hg.id)}
                                            />
                                        ))}
                                </Grid>
                            </>
                        )}
                        <button
                            type="button"
                            className="button is-warning"
                            disabled={picked === null}
                            onClick={() => {
                                whenDone(controller.allianceSuggest(a.id, picked, backup), (out) => {
                                    setResult(out);
                                    props.onChange();
                                });
                            }}
                        >
                            🎯 Suggest {picked !== null ? controller.player(picked).name : "a target"}
                            {picked !== null && backup !== null ? ` (plan B: ${controller.player(backup).name})` : ""}
                        </button>{" "}
                        <button
                            type="button"
                            className="button is-light"
                            onClick={() => {
                                whenDone(controller.allianceSuggest(a.id, null), (out) => {
                                    setResult(out);
                                    props.onChange();
                                });
                            }}
                        >
                            No suggestion
                        </button>
                    </div>
                ))}
            {panel === "backstab" && (
                <div>
                    <Subtle>
                        Leak {a.name}'s plans to someone outside it. They'll trust you more and turn on the rest of the
                        alliance, but if you get caught, you're out. Higher Social makes you harder to catch.
                    </Subtle>
                    <Grid>
                        {outsiders.map((hg) => (
                            <Face key={hg.id} hg={hg} small={true} selected={leakTo === hg.id} onClick={() => setLeakTo(hg.id)} />
                        ))}
                    </Grid>
                    <button
                        type="button"
                        className="button is-danger"
                        disabled={leakTo === null}
                        onClick={() => {
                            whenDone(controller.leak(a.id, leakTo!), (out) => {
                                setResult((out || []).map((o) => `${o.good ? "👍" : "👎"} ${o.text}`));
                                setPanel("target");
                                if (!a.memberIds.includes(me.id)) setGone(true);
                                props.onChange();
                            });
                        }}
                    >
                        🐍 Leak to {leakTo !== null ? controller.player(leakTo).name : "…"}
                    </button>
                </div>
            )}
            {panel === "leave" && (
                <div>
                    <Subtle>
                        Walk away from {a.name}. The others won't like it, and they won't count on you any more (nor you on them).
                        Are you sure?
                    </Subtle>
                    <button
                        type="button"
                        className="button is-danger"
                        onClick={() => {
                            whenDone(controller.leave(a.id), (out) => {
                                if (out) setResult([out.text]);
                                setGone(true);
                                props.onChange();
                            });
                        }}
                    >
                        🚪 Yes, leave {a.name}
                    </button>{" "}
                    <button type="button" className="button is-light" onClick={() => setPanel("target")}>
                        No, stay
                    </button>
                </div>
            )}
        </div>
    );
}

// Alliance time: each of the player's alliances meets to pick a target. Players can also backstab.
export function AllianceScreen(props: AllianceScreenProps) {
    const { controller } = props;
    const me = controller.socialViewer;
    // keep showing alliances the player leaves or gets kicked out of during this screen
    const [alliances] = React.useState(() => controller.meetingAlliancesOf(me.id));
    const hohId = controller.state.step === Step.AllianceHoh ? controller.state.week.hohId : undefined; // asking about nominations
    const [, rerender] = React.useState(0);
    // online: social time is still on for the others, so you can go back to it (say, to answer a text)
    const session = controller.socialTogether ? sessionFor(controller) : null;
    const backable = !!session && controller.backToSocialOpen();
    const round = controller.allianceRound();
    return (
        <Panel>
            <Title>🤝 Alliance time</Title>
            <Subtle>{props.blockName}</Subtle>
            {controller.multiplayer && !session && <Subtle>{me.name}'s turn</Subtle>}
            {session && backable && <TextsBanner session={session} me={me.id} onOpen={() => controller.backToSocial()} action="Go back and answer" />}
            {hohId !== undefined && (
                <Subtle>
                    {hohId === me.id
                        ? "👑 You're Head of Household. Your alliance weighs in: who should you nominate?"
                        : `👑 ${controller.player(hohId).name} won Head of Household and wants your alliance's help: who should go up?`}
                </Subtle>
            )}
            {round === "before" && <Subtle>Alliances meet first: make a plan, then go work the house. You'll meet again after social time.</Subtle>}
            {round === "after" && <Subtle>Back together after social time: stick with the plan, or change it.</Subtle>}
            <Subtle>
                Your alliances meet to agree on a target. Allies protect each other, so a strong alliance keeps you safe. When
                an alliance can't agree, its chemistry drops.
            </Subtle>
            {alliances.map((a) => (
                <AllianceCard key={a.id} controller={controller} alliance={a} onChange={() => rerender((n) => n + 1)} />
            ))}
            <BigButton kind="primary" onClick={controller.endAlliance}>
                Done
            </BigButton>
            {backable && (
                <BigButton kind="light" onClick={() => controller.backToSocial()}>
                    ↩️ Back to social time
                </BigButton>
            )}
        </Panel>
    );
}
