import { withMyInterests } from "../../career/myInterests";
import { InterestsPicker } from "./interestsPicker";
import React from "react";
import { t } from "../../i18n/i18n";
import { getById, PlayerProfile } from "../../model";
import { cast$, pushToMainContentStream } from "../../subjects/subjects";
import { Screens } from "../../components/topbar/topBar";
import { actorOf, PlayerModeController, PlayerSave, Prompt } from "../playerModeController";
import { NetSession, NetStatus, SessionOptions, setActiveSession, sessionFor, REACTIONS } from "../net/netSession";
import { clearTitleFlag, notifyState, NotifyState, setNotifications, turnWatcher } from "../net/notify";
import { cleanRoomCode, joinLink, listPublicGames, newRoomCode, openRoom, parseInvite, PublicGame } from "../net/room";
import { buildOnlineSeason, defaultSetup, houseOf, lobbyJury, maxHouse, minHouse } from "../net/lobby";
import { DifficultyPicker, RulesEditor, rulesSummary } from "./rulesEditor";
import { difficultyLabel, withDefaults } from "../rules";
import { HOH, VETO } from "../terms";
import { inlineBlobImages, readOnlineSave, clearOnlineSave } from "../save/serialize";
import { BigButton, Face, Grid, Loading, Panel, Subtle, Title } from "./common";
import { cartoonFor } from "../../cartoon/cartoon";
import { FaceEditor } from "./faceEditor";
import { ensureProfile } from "./profilePage";
import { profile$ } from "../../prefs/profile";
import { castSource, launch, showSeasonSoFar, Stepper } from "./playerSetup";

// ---------- starting and joining ----------

const sessionOptions: SessionOptions = {
    launch: (controller: PlayerModeController, save: PlayerSave, fresh: boolean) => {
        showSeasonSoFar(save, fresh);
        const session = sessionFor(controller);
        launch(controller, session ? `net:${session.code}` : undefined);
    },
};

// What the host builds the season from (only the host's device has it).
let hostCast: { cast: PlayerProfile[]; hohPlaysVeto: boolean } | null = null;

// The host's side: open a room right away. The house starts full of bots; friends take their places.
export async function hostOnlineGame(): Promise<void> {
    const source = castSource();
    // uploaded portraits only work on this device: inline them so everyone can see them
    const cast = source.cast.map((hg) => ({ ...hg }));
    await inlineBlobImages(cast);
    hostCast = { cast, hohPlaysVeto: source.hohPlaysVeto };
    const code = newRoomCode();
    const room = await openRoom(code);
    const cards = cast.map((hg) => ({ name: hg.name, imageURL: hg.imageURL }));
    const session = NetSession.hostLobby(room, code, defaultSetup(cast.length), cards, sessionOptions);
    setActiveSession(session);
    pushToMainContentStream(<OnlineLobby session={session} />, Screens.Ingame);
}

// The start screen's button: shows any trouble opening the room instead of failing silently.
export function HostOnlineButton(props: { disabled?: boolean }) {
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    return (
        <>
            <button
                className="button is-warning"
                disabled={props.disabled || busy}
                onClick={() =>
                    // the first time: the profile page, then the room
                    ensureProfile(async () => {
                        setBusy(true);
                        setError(null);
                        try {
                            await hostOnlineGame();
                        } catch (e) {
                            console.error(e);
                            setError(t("Couldn't open a room. Check your internet connection and try again."));
                            setBusy(false);
                        }
                    })
                }
            >
                {busy ? t("Opening a room…") : t("Host a game")}
            </button>
            {error && <span style={{ color: "var(--bbb-rose-text)", flexBasis: "100%" }}>{error}</span>}
        </>
    );
}

// autoJoin: came from an invite link, so go straight in
export function showJoinScreen(code?: string, autoJoin: boolean = false) {
    ensureProfile(() => pushToMainContentStream(<JoinOnline initialCode={code} autoJoin={autoJoin} />, Screens.Ingame));
}

// A `?join=CODE` link: open the join screen with the code filled in.
export function joinCodeFromUrl(): string | null {
    try {
        const code = new URLSearchParams(window.location.search).get("join");
        return code ? cleanRoomCode(code) : null;
    } catch (e) {
        return null;
    }
}

function useStatus(session: NetSession): NetStatus {
    const [status, setStatus] = React.useState(session.status$.value);
    React.useEffect(() => {
        const sub = session.status$.subscribe(setStatus);
        return () => sub.unsubscribe();
    }, [session]);
    return status;
}

function CopyButton(props: { text: string; label: string }) {
    const [copied, setCopied] = React.useState(false);
    return (
        <button
            type="button"
            className="button is-light is-small"
            onClick={() => {
                try {
                    navigator.clipboard.writeText(props.text).then(() => setCopied(true));
                } catch (e) {
                    // no clipboard: the code is on screen anyway
                }
            }}
        >
            {copied ? "✓ Copied" : props.label}
        </button>
    );
}

// Sends the invite link through the phone's share sheet (WhatsApp, Messages…), or copies it.
function ShareLinkButton(props: { code: string }) {
    const [copied, setCopied] = React.useState(false);
    const link = joinLink(props.code);
    const canShare = typeof navigator !== "undefined" && typeof (navigator as any).share === "function";
    return (
        <button
            type="button"
            className="button is-warning"
            onClick={async () => {
                if (canShare) {
                    try {
                        await (navigator as any).share({ title: "Houseguests", text: "Join my Houseguests season!", url: link });
                        return;
                    } catch (e) {
                        // cancelled, or not allowed: copy it instead
                    }
                }
                try {
                    await navigator.clipboard.writeText(link);
                    setCopied(true);
                } catch (e) {
                    // no clipboard: the link is on screen to copy by hand
                }
            }}
        >
            {copied ? "✓ Link copied: send it to your friends" : canShare ? "📤 Share invite link" : "🔗 Copy invite link"}
        </button>
    );
}

// How friends get in: a link that drops them straight into the game (the code still works too).
function RoomCode(props: { code: string }) {
    const link = joinLink(props.code);
    return (
        <div className="bbb-room-code">
            <span>Send friends this link: opening it puts them straight in the game</span>
            <input className="input bbb-invite-link" type="text" readOnly value={link} onFocus={(e) => e.target.select()} />
            <div className="bbb-room-actions">
                <ShareLinkButton code={props.code} />
            </div>
            <span className="bbb-room-fallback">
                or join from the start screen with code <b>{props.code}</b> <CopyButton text={props.code} label="📋" />
            </span>
        </div>
    );
}

// your name for online games, remembered on this device (never required: storage can be unavailable)
const NAME_KEY = "bbb-online-name";

function loadName(): string {
    try {
        return window.localStorage.getItem(NAME_KEY) || "";
    } catch (e) {
        return "";
    }
}

function saveName(name: string) {
    try {
        window.localStorage.setItem(NAME_KEY, name);
    } catch (e) {
        // fine: it just won't be remembered
    }
}

// a photo, shrunk to a small data URL so it can be sent to everyone
async function photoURLFromBlob(url: string): Promise<string> {
    const hg = { imageURL: url };
    await inlineBlobImages([hg], 128);
    return hg.imageURL.startsWith("data:") ? hg.imageURL : "";
}

// ---------- the lobby ----------

export function OnlineLobby(props: { session: NetSession }) {
    const status = useStatus(props.session);
    // a public house is only listed while its lobby is on the host's screen
    React.useEffect(() => {
        props.session.setLobbyShown(true);
        return () => props.session.setLobbyShown(false);
    }, [props.session]);
    if (status.setup) return <LobbyRoom session={props.session} status={status} />;
    return <SeatPicker session={props.session} status={status} />;
}

// Before the season: the house, full of bots, and everyone joining takes a bot's place.
function LobbyRoom(props: { session: NetSession; status: NetStatus }) {
    const { session, status } = props;
    const setup = status.setup!;
    const cast = status.cast;
    const mine = status.mySeat;
    const [name, setName] = React.useState(() => (mine ? mine.name : loadName()));
    // a face: the one they sat down with, or their profile's (when they're going by its name)
    const [photo, setPhoto] = React.useState<string | null>(() => {
        if (mine) return mine.castIndex === null ? mine.imageURL : null;
        const p = profile$.value;
        return p && p.imageURL && !p.imageURL.startsWith("blob:") && p.name === loadName() ? p.imageURL : null;
    });
    const [starting, setStarting] = React.useState(false);
    const [startError, setStartError] = React.useState<string | null>(null);
    const [designing, setDesigning] = React.useState(false);
    const house = houseOf(setup, cast);
    const players = setup.seats.length;
    const bots = house.length - players;
    const wanted = Math.min(house.length, Math.max(players, setup.wantPlayers || 0));
    const missing = wanted - players;
    const connected = (peerId: string) => peerId === status.selfId || status.peers.includes(peerId);

    const joinAsMe = () => {
        const clean = name.trim();
        if (!clean) return;
        saveName(clean);
        session.takeSeat(withMyInterests({ name: clean, imageURL: photo || cartoonFor(clean), castIndex: null as number | null }));
    };

    const joinAs = (castIndex: number) => {
        const card = cast[castIndex];
        session.takeSeat(withMyInterests({ name: card.name, imageURL: card.imageURL, castIndex: castIndex as number | null }));
    };

    const start = async () => {
        if (!hostCast) return;
        setStarting(true);
        setStartError(null);
        try {
            const { save, claims } = buildOnlineSeason(setup, hostCast.cast, cast$.value.options || {}, hostCast.hohPlaysVeto);
            session.startSeason(save, claims);
        } catch (e) {
            console.error(e);
            setStartError("Couldn't start the season. Try again.");
            setStarting(false);
        }
    };

    return (
        <Panel>
            <div className="bbb-hero small">
                <div className="bbb-hero-kicker">Online season</div>
                <Title>{status.isHost ? "Your house is open" : "You're in the lobby"}</Title>
                <Subtle>
                    Everyone plays on their own phone or computer. Each friend who joins takes a bot's place.
                    {status.isHost && " Keep this tab open while you play: your device runs the show."}
                </Subtle>
            </div>
            <RoomCode code={status.code} />
            {/* set before taking a seat: they go with it */}
            {!mine && <InterestsPicker />}

            <div className="bbb-lobby-me">
                {mine ? (
                    <div className="bbb-lobby-seated">
                        <img src={mine.imageURL} alt="" />
                        <div>
                            <b>You're in as {mine.name}</b>
                            <br />
                            <button type="button" className="bbb-link-button" onClick={() => session.leaveSeat()}>
                                Leave the house
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        <b>Join the house</b>
                        <form
                            className="bbb-add-yourself"
                            onSubmit={(e) => {
                                e.preventDefault();
                                joinAsMe();
                            }}
                        >
                            <input
                                className="input"
                                type="text"
                                maxLength={24}
                                placeholder="Your name"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                            />
                            <button type="button" className="button is-light" title="Design your avatar" onClick={() => setDesigning(!designing)}>
                                {photo ? <img className="bbb-lobby-avatar" src={photo} alt="" /> : "🎨"}
                            </button>
                            <button type="submit" className="button is-warning" disabled={!name.trim()}>
                                🎮 Join
                            </button>
                        </form>
                        {designing && (
                            <FaceEditor
                                original={{ name: name.trim() || "You", imageURL: cartoonFor(name.trim() || "You") }}
                                current={{ name: name.trim() || "You", imageURL: photo || cartoonFor(name.trim() || "You") }}
                                onSave={async (look) => {
                                    setName(look.name);
                                    // a photo goes to the other devices inline
                                    setPhoto(look.imageURL.startsWith("blob:") ? (await photoURLFromBlob(look.imageURL)) || null : look.imageURL);
                                    setDesigning(false);
                                }}
                                onCancel={() => setDesigning(false)}
                            />
                        )}
                        <Subtle>…or tap a houseguest below to play as them.</Subtle>
                    </>
                )}
                {status.notice && <Subtle style={{ color: "var(--bbb-gold-text)" }}>{status.notice}</Subtle>}
            </div>

            {status.isHost ? (
                <HostSettings session={session} status={status} />
            ) : (
                <Subtle>
                    <b>{house.length}</b> houseguests · {difficultyLabel(setup.difficulty)} difficulty · jury of {lobbyJury(setup, house.length)}
                    {(setup.paceHours || 0) > 0 && <> · ⏰ {PACES.find((p) => p.hours === setup.paceHours)?.label || `${setup.paceHours} hours`} between comps</>}
                    {(setup.turnSeconds || 0) > 0 && <> · ⏱️ {TURN_LIMITS.find((x) => x.seconds === setup.turnSeconds)?.label || `${setup.turnSeconds}s`} to act</>}
                    {setup.powers === "surprise" && " · secret powers"}
                    {setup.battleBack && " · battle back"}
                    {setup.hideSkills && " · skill randomizer"}
                    {setup.hohPlaysVeto === false && ` · the ${HOH} sits out the ${VETO}`}
                    {rulesSummary(withDefaults(setup.rules)).map((r) => ` · ${r}`)}
                </Subtle>
            )}

            <div className="bbb-setup-summary">
                🎮 <b>{players}</b> player{players === 1 ? "" : "s"} · 🤖 <b>{bots}</b> bot{bots === 1 ? "" : "s"}
            </div>
            {missing > 0 && (
                <Subtle className="bbb-lobby-waiting">
                    ⏳ Waiting for {missing} more player{missing === 1 ? "" : "s"} ({players} of {wanted} here).{" "}
                    {status.isHost ? "Wait for them, or start now and bots take the empty spots." : "The host can wait, or start now with bots in the empty spots."}
                </Subtle>
            )}
            <Grid>
                {house.map((spot) =>
                    spot.kind === "player" ? (
                        <Face
                            key={`p-${spot.seat.peerId}`}
                            hg={spot.seat}
                            selected={spot.seat.peerId === status.selfId}
                            caption={
                                spot.seat.peerId === status.selfId ? (
                                    <b>
                                        🎮 You
                                        {spot.seat.flagged && <span className="bbb-flagged"> 🚨 caught cheating</span>}
                                    </b>
                                ) : (
                                    <span>
                                        {connected(spot.seat.peerId) ? "🎮 player" : "⚪ away"}
                                        {spot.seat.flagged && (
                                            <span className="bbb-flagged" title="Caught cheating in the last week">
                                                {" "}
                                                🚨 caught cheating
                                            </span>
                                        )}
                                        {status.isHost && (
                                            <button
                                                type="button"
                                                className="bbb-kick"
                                                title={`Remove ${spot.seat.name} from this game`}
                                                aria-label={`Remove ${spot.seat.name} from this game`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    if (sure(`Remove ${spot.seat.name} from this game? They won't be able to join it again.`)) session.kick({ peerId: spot.seat.peerId });
                                                }}
                                            >
                                                ✖
                                            </button>
                                        )}
                                    </span>
                                )
                            }
                        />
                    ) : (
                        <Face
                            key={`b-${spot.castIndex}`}
                            hg={spot.card}
                            onClick={() => joinAs(spot.castIndex)}
                            caption={<span>🤖 tap to play</span>}
                        />
                    )
                )}
            </Grid>

            {status.isHost ? (
                <>
                    {!mine && <Subtle>Join the house yourself before you start.</Subtle>}
                    {startError && <Subtle style={{ color: "var(--bbb-rose-text)" }}>{startError}</Subtle>}
                    <BigButton kind="success" disabled={!mine || starting || !hostCast} onClick={start}>
                        {starting
                            ? "Starting…"
                            : missing > 0
                            ? `Start now: bots take the ${missing} empty spot${missing === 1 ? "" : "s"}`
                            : `Start the season (${players} player${players === 1 ? "" : "s"})`}
                    </BigButton>
                </>
            ) : (
                <Subtle>⏳ The host starts the season when everyone's in, or earlier with bots.</Subtle>
            )}
        </Panel>
    );
}

function HostSettings(props: { session: NetSession; status: NetStatus }) {
    const { session, status } = props;
    const setup = status.setup!;
    const min = minHouse(setup);
    const max = maxHouse(setup, status.cast.length);
    const jury = lobbyJury(setup, setup.size);
    const maxJury = Math.max(1, setup.size - 2 - ((setup.size - 2) % 2 === 0 ? 1 : 0));
    const hohVeto = setup.hohPlaysVeto ?? castSource().hohPlaysVeto;
    const players = setup.seats.length;
    return (
        <div className="bbb-lobby-settings">
            <div className="bbb-setting">
                <b>👁️ Who can join</b>
                <div className="bbb-segmented">
                    <button type="button" className={!setup.isPublic ? "is-active" : ""} onClick={() => session.updateSetup({ isPublic: false })}>
                        🔒 Private
                    </button>
                    <button type="button" className={setup.isPublic ? "is-active" : ""} onClick={() => session.updateSetup({ isPublic: true })}>
                        🌍 Public
                    </button>
                </div>
                <small className="bbb-subtle">
                    {setup.isPublic
                        ? "Listed on the start screen under Games waiting to start, until the season starts: anyone can join. Your name in the house is shown with it."
                        : "Only people you send the link or code to can join."}
                </small>
            </div>
            <div className="bbb-steppers">
                <Stepper label="🏠 Houseguests" value={setup.size} min={min} max={max} onChange={(size) => session.updateSetup({ size })} />
            </div>
            <DifficultyPicker value={setup.difficulty} onChange={(difficulty) => session.updateSetup({ difficulty })} />
            <div className="bbb-setting">
                <b>🤫 Secret powers</b>
                <div className="bbb-segmented">
                    {(["off", "surprise"] as const).map((m) => (
                        <button key={m} type="button" className={setup.powers === m ? "is-active" : ""} onClick={() => session.updateSetup({ powers: m })}>
                            {m === "off" ? "Off" : "Surprise me"}
                        </button>
                    ))}
                </div>
            </div>
            <div className="bbb-steppers">
                <Stepper
                    label="👥 Players to wait for"
                    value={Math.max(players, setup.wantPlayers || players)}
                    min={Math.max(1, players)}
                    max={setup.size}
                    onChange={(wantPlayers) => session.updateSetup({ wantPlayers })}
                />
            </div>
            <div className="bbb-setting">
                <b>⏱️ Time to act</b>
                <div className="bbb-segmented">
                    {TURN_LIMITS.map((x) => (
                        <button key={x.seconds} type="button" className={(setup.turnSeconds || 0) === x.seconds ? "is-active" : ""} onClick={() => session.updateSetup({ turnSeconds: x.seconds })}>
                            {x.label}
                        </button>
                    ))}
                </div>
                <small className="bbb-subtle">
                    {(setup.turnSeconds || 0) > 0
                        ? "Each decision (a social turn, an alliance meeting, a vote, a ceremony, a comp on top of its own clock) has this long. Every move resets the clock. When time's up, a bot makes that one call, and the player's back in control after."
                        : "No limit: the season waits for everyone, however long they take."}
                </small>
            </div>
            <div className="bbb-setting">
                <b>⏰ Pace</b>
                <div className="bbb-segmented">
                    {PACES.map((p) => (
                        <button key={p.hours} type="button" className={(setup.paceHours || 0) === p.hours ? "is-active" : ""} onClick={() => session.updateSetup({ paceHours: p.hours })}>
                            {p.label}
                        </button>
                    ))}
                </div>
                <small className="bbb-subtle">
                    {(setup.paceHours || 0) > 0
                        ? "Real time: a break before each comp and each eviction (Head of Household one day, Veto the next…). If every player votes to move on, the next part starts right away. The host's device runs the clock, so keep this tab open, or come back to it."
                        : "Live: play straight through in one sitting."}
                </small>
            </div>
            <label className="bbb-toggle">
                <input type="checkbox" checked={!!setup.battleBack} onChange={(e) => session.updateSetup({ battleBack: e.target.checked })} />
                <span>
                    🔙 <b>Battle Back</b>: right before the jury starts, everyone who's been evicted plays one comp, and the winner comes back.
                </span>
            </label>
            <label className="bbb-toggle">
                <input type="checkbox" checked={setup.hideSkills} onChange={(e) => session.updateSetup({ hideSkills: e.target.checked })} />
                <span>
                    🎲 <b>Skill randomizer</b>: secret, random scores for everyone (Likability, Persuasion, Physical, Memory, Brains), revealed when the season ends.
                </span>
            </label>
            <RulesEditor
                rules={withDefaults(setup.rules)}
                onChange={(rules) => session.updateSetup({ rules })}
                jury={{ value: jury, min: 1, max: maxJury, onChange: (n) => session.updateSetup({ jury: Math.max(1, Math.min(maxJury, n > jury ? jury + 2 : jury - 2)) }) }}
                hohPlaysVeto={{ value: hohVeto, onChange: (on) => session.updateSetup({ hohPlaysVeto: on }) }}
                online={true}
            />
        </div>
    );
}

// How long players have for each decision.
const TURN_LIMITS = [
    { seconds: 0, label: "No limit" },
    { seconds: 60, label: "1 min" },
    { seconds: 120, label: "2 min" },
    { seconds: 300, label: "5 min" },
    { seconds: 900, label: "15 min" },
    { seconds: 3600, label: "1 hour" },
];

// Real time: how long the breaks between comps last.
const PACES = [
    { hours: 0, label: "Live" },
    { hours: 1, label: "1 hour" },
    { hours: 3, label: "3 hours" },
    { hours: 12, label: "12 hours" },
    { hours: 24, label: "1 day" },
    { hours: 48, label: "2 days" },
];

// After the season started: a returning (or late) device picks which player it is.
function SeatPicker(props: { session: NetSession; status: NetStatus }) {
    const { session, status } = props;
    const mine = status.localPlayerId;
    const connected = (peerId?: string) => !!peerId && (peerId === status.selfId || status.peers.includes(peerId));
    const claimed = status.slots.filter((s) => connected(status.claims[s.id])).length;
    return (
        <Panel>
            <div className="bbb-hero small">
                <div className="bbb-hero-kicker">Online season</div>
                <Title>{status.started ? "The season's already on" : "Connecting…"}</Title>
                <Subtle>Everyone plays on their own phone or computer.</Subtle>
            </div>
            <RoomCode code={status.code} />
            {status.slots.length === 0 ? (
                <Loading text="Connecting to the room…" detail="If nothing happens, check the code, and that the host has the game open." />
            ) : (
                <>
                    <Subtle>
                        {mine !== null || status.spectating
                            ? "Loading the season…"
                            : status.started
                            ? "Which player are you? Tap yourself to jump back in, or just watch."
                            : "Which player are you? Tap yourself to jump back in."}
                    </Subtle>
                    <Grid>
                        {status.slots.map((slot) => {
                            const holder = status.claims[slot.id];
                            const isMine = mine === slot.id;
                            const taken = connected(holder) && !isMine;
                            return (
                                <Face
                                    key={slot.id}
                                    hg={slot}
                                    selected={isMine}
                                    dim={taken}
                                    onClick={taken || isMine ? undefined : () => session.claim(slot.id)}
                                    caption={isMine ? <b>🎮 You</b> : taken ? <span>🟢 playing</span> : <span>tap if this is you</span>}
                                />
                            );
                        })}
                    </Grid>
                    <Subtle>
                        {claimed}/{status.slots.length} players connected
                    </Subtle>
                    {status.started && mine === null && !status.spectating && (
                        <div className="bbb-watch">
                            <button type="button" className="button is-light" onClick={() => session.watch()}>
                                👀 {t("Just watch")}
                            </button>
                            <Subtle>Follow the season live as a spectator: you see what the whole house sees, never anyone's private screens.</Subtle>
                        </div>
                    )}
                </>
            )}
        </Panel>
    );
}

// ---------- joining ----------

export function JoinOnline(props: { initialCode?: string; autoJoin?: boolean }) {
    const saved = readOnlineSave();
    const [text, setText] = React.useState(props.initialCode || "");
    const code = parseInvite(text);
    const [session, setSession] = React.useState<NetSession | null>(null);
    const [error, setError] = React.useState<string | null>(null);
    const [busy, setBusy] = React.useState(false);

    const join = async (target: string, rejoin: boolean) => {
        setBusy(true);
        setError(null);
        try {
            const room = await openRoom(target);
            const s = NetSession.join(room, target, sessionOptions, rejoin && saved ? { playerId: saved.playerId, json: saved.json } : undefined);
            setActiveSession(s);
            setSession(s);
        } catch (e) {
            console.error(e);
            setError("Couldn't connect. Check your internet connection and try again.");
        }
        setBusy(false);
    };

    // opened from an invite link: join right away (rejoining if it's the season this device was playing)
    const autoJoined = React.useRef(false);
    React.useEffect(() => {
        if (!props.autoJoin || autoJoined.current || code.length !== 6) return;
        autoJoined.current = true;
        join(code, !!saved && saved.code === code);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (session) return <OnlineLobby session={session} />;
    const valid = code.length === 6;
    if (props.autoJoin && valid && !error) {
        return (
            <Panel>
                <div className="bbb-hero small">
                    <div className="bbb-hero-kicker">Online season</div>
                    <Title>Joining the game…</Title>
                </div>
                <Loading text="Connecting to your friends…" detail="This takes a few seconds." />
            </Panel>
        );
    }
    return (
        <Panel>
            <div className="bbb-hero small">
                <div className="bbb-hero-kicker">Online season</div>
                <Title>Join a game</Title>
                <Subtle>Paste the invite link your host sent you, or type the room code from their screen.</Subtle>
            </div>
            <form
                className="bbb-add-yourself"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (valid) join(code, !!saved && saved.code === code);
                }}
            >
                <input
                    className="input"
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    placeholder="Invite link or code (ABC123)"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                />
                <button type="submit" className="button is-warning" disabled={!valid || busy}>
                    {busy ? "Connecting…" : "Join"}
                </button>
            </form>
            {text.trim() && !valid && <Subtle>That doesn't look like an invite link or a 6-letter code.</Subtle>}
            {saved && saved.code !== code && (
                <p style={{ marginTop: 12 }}>
                    <button type="button" className="button is-light" disabled={busy} onClick={() => join(saved.code, true)}>
                        ↩ Rejoin your last online season ({saved.code})
                    </button>
                </p>
            )}
            {error && <Subtle style={{ color: "var(--bbb-rose-text)" }}>{error}</Subtle>}
        </Panel>
    );
}

// ---------- public games, on the start screen ----------

const PUBLIC_REFRESH_MS = 15000;

// The start screen's panel: every public lobby still waiting to start, for anyone to walk into.
export function PublicGames() {
    const [games, setGames] = React.useState<PublicGame[] | null>(null);
    const [failed, setFailed] = React.useState(false);
    React.useEffect(() => {
        if (process.env.NODE_ENV === "test") return; // no relay in tests
        let alive = true;
        let timer: any = null;
        const load = async () => {
            try {
                const list = await listPublicGames();
                if (alive) {
                    setGames(list);
                    setFailed(false);
                }
            } catch (e) {
                // keep showing what we had: it's tried again shortly
                if (alive) setFailed(true);
            }
            if (alive) timer = setTimeout(load, PUBLIC_REFRESH_MS);
        };
        load();
        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, []);
    return (
        <div className="bbb-mode-card bbb-public-games">
            <h3>🚪 {t("Games waiting to start")}</h3>
            <p>{t("Online houses open to anyone. Jump in and take a bot's place before the host starts the season.")}</p>
            {games === null ? (
                <small className="bbb-subtle">{failed ? t("Couldn't reach the game server. Trying again…") : t("Looking for games…")}</small>
            ) : games.length === 0 ? (
                <small className="bbb-subtle">{t("No games waiting right now. Host one and anyone can join!")}</small>
            ) : (
                <div className="bbb-public-list">
                    {games.map((g) => (
                        <div key={g.code} className="bbb-public-game">
                            <span>
                                <b>{g.host ? t("{name}'s house", { name: g.host }) : t("House {code}", { code: g.code })}</b>
                                <small className="bbb-subtle">
                                    🎮 {g.players}
                                    {g.want > g.players ? `/${g.want}` : ""} · 🏠 {g.size} · {difficultyLabel(g.difficulty as any)}
                                    {g.paceHours > 0 && ` · ⏰ ${PACES.find((p) => p.hours === g.paceHours)?.label || `${g.paceHours} hours`}`}
                                    {g.turnSeconds > 0 && ` · ⏱️ ${TURN_LIMITS.find((x) => x.seconds === g.turnSeconds)?.label || `${g.turnSeconds}s`}`}
                                </small>
                            </span>
                            <button type="button" className="button is-warning is-small" onClick={() => showJoinScreen(g.code, true)}>
                                {t("Join")}
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

// ---------- in the game ----------

// The strip at the top of an online game: the room code and who's connected.
function sure(message: string): boolean {
    try {
        return window.confirm(message);
    } catch (e) {
        return true; // no dialogs (tests)
    }
}

// The reactions that just came in, by player: each shows for a few seconds.
function useReactions(session: NetSession): { [playerId: number]: string } {
    const [shown, setShown] = React.useState<{ [playerId: number]: { emoji: string; at: number } }>({});
    React.useEffect(() => {
        const timers: any[] = [];
        const sub = session.reactions$.subscribe((r) => {
            setShown((s) => ({ ...s, [r.playerId]: { emoji: r.emoji, at: r.at } }));
            timers.push(
                setTimeout(
                    () =>
                        setShown((s) => {
                            if (!s[r.playerId] || s[r.playerId].at !== r.at) return s;
                            const { [r.playerId]: _gone, ...rest } = s;
                            return rest;
                        }),
                    3500
                )
            );
        });
        return () => {
            sub.unsubscribe();
            timers.forEach(clearTimeout);
        };
    }, [session]);
    const out: { [playerId: number]: string } = {};
    Object.keys(shown).forEach((id) => (out[Number(id)] = shown[Number(id)].emoji));
    return out;
}

// While a season is on: tells the player when it's their move, or when someone writes to them, if the game's tab
// is in the background (see notify.ts).
function useTurnNotifications(session: NetSession, controller: PlayerModeController) {
    React.useEffect(() => {
        const watcher = turnWatcher();
        const check = () => {
            const me = session.localPlayerId;
            if (me === null || controller.player(me).isEvicted) return watcher.update(null, () => "");
            const own = controller.personal$.value[me];
            const shared = controller.prompt$.value;
            const mine: Prompt | null =
                own && !["socialDone", "waiting"].includes(own.kind) ? own : shared && actorOf(shared) === me && shared.kind !== "gameOver" ? shared : null;
            const key = mine ? `${controller.gameState.phase}:${controller.state.step}:${mine.kind}:${(mine as any).title || ""}` : null;
            watcher.update(key, () => {
                if (!mine) return "";
                if (mine.kind === "choose") return mine.title;
                if (mine.kind === "compPlay") return `The ${mine.comp.name} is on.`;
                if (mine.kind === "social") return "It's your social time.";
                if (mine.kind === "breakVote") return `Next up: ${mine.next}.`;
                return "The house is waiting for you.";
            });
        };
        const chat = () => watcher.chat(session.chat$.value, session.localPlayerId, (id) => controller.player(id).name);
        const subs = [controller.prompt$.subscribe(check), controller.personal$.subscribe(check), session.chat$.subscribe(chat)];
        const seen = () => {
            if (!document.hidden) clearTitleFlag();
        };
        document.addEventListener("visibilitychange", seen);
        return () => {
            subs.forEach((s) => s.unsubscribe());
            document.removeEventListener("visibilitychange", seen);
            clearTitleFlag();
        };
    }, [session, controller]);
}

const BELL_TITLE: { [state in NotifyState]: string } = {
    on: "Notifications are on: you'll be told when it's your move, while this tab is open in the background. Tap to turn them off.",
    off: "Tell me when it's my move (while this tab is open in the background)",
    blocked: "Your browser is blocking notifications for this site. Allow them in the site's settings to turn this on.",
    unsupported: "This browser can't show notifications.",
};

export function OnlineBar(props: { session: NetSession; controller: PlayerModeController }) {
    const status = useStatus(props.session);
    const me = status.localPlayerId;
    useTurnNotifications(props.session, props.controller);
    const [bell, setBell] = React.useState<NotifyState>(() => notifyState());
    const reactions = useReactions(props.session);
    return (
        <div className="bbb-online-bar">
            <span>
                🌐 <b>{status.code}</b>
                {status.isHost && " · 👑 host"}
                {status.spectating && " · 👀 watching"} <CopyButton text={joinLink(status.code)} label="🔗 invite link" />
                {me !== null && bell !== "unsupported" && (
                    <button
                        type="button"
                        className="bbb-bell"
                        aria-pressed={bell === "on"}
                        aria-label={BELL_TITLE[bell]}
                        title={BELL_TITLE[bell]}
                        disabled={bell === "blocked"}
                        onClick={async () => setBell(await setNotifications(bell !== "on"))}
                    >
                        {bell === "on" ? "🔔" : "🔕"}
                    </button>
                )}
            </span>
            <span className="bbb-online-players">
                {status.slots.map((slot) => {
                    const on = props.session.isConnected(slot.id);
                    const bot = props.controller.isAutopilot(slot.id);
                    const title = on && bot
                        ? `${slot.name} is back: a bot finishes this comp for them, then they're in control again`
                        : on
                        ? `${slot.name} is connected`
                        : bot
                        ? `${slot.name} isn't connected: a bot is playing for them` : `${slot.name} isn't connected`;
                    return (
                        <span key={slot.id} className={on ? "is-on" : ""} title={title}>
                            <img src={getById(props.controller.gameState, slot.id).imageURL} alt="" />
                            {slot.id === me ? "You" : slot.name}
                            {bot && " 🤖"}
                            {reactions[slot.id] && (
                                <span className="bbb-reaction" aria-label={`${slot.name} reacted ${reactions[slot.id]}`}>
                                    {reactions[slot.id]}
                                </span>
                            )}
                            {status.isHost && slot.id !== me && status.claims[slot.id] && (
                                <button
                                    type="button"
                                    className="bbb-kick"
                                    title={`Remove ${slot.name}: a bot plays for them from here on`}
                                    aria-label={`Remove ${slot.name} from this game`}
                                    onClick={() => {
                                        if (sure(`Remove ${slot.name} from this game? A bot plays for them from here on, and they can't come back.`)) props.session.kick({ playerId: slot.id });
                                    }}
                                >
                                    ✖
                                </button>
                            )}
                        </span>
                    );
                })}
            </span>
            {status.notice && <span className="bbb-online-notice">{status.notice}</span>}
            {me !== null && (
                <span className="bbb-react-bar" role="group" aria-label="React">
                    {REACTIONS.map((emoji) => (
                        <button key={emoji} type="button" aria-label={`React ${emoji}`} onClick={() => props.session.react(emoji)}>
                            {emoji}
                        </button>
                    ))}
                </span>
            )}
        </div>
    );
}

// The start screen: the online game this device was in, if it may still be going.
export function RejoinBanner(): JSX.Element | null {
    const saved = readOnlineSave();
    const [gone, setGone] = React.useState(false);
    if (!saved || gone) return null;
    return (
        <div className="bbb-rejoin" role="status">
            <span>
                🌐 {t("You were in an online game ({code}). If it's still going, your seat is waiting.", { code: saved.code })}
            </span>
            <span className="bbb-rejoin-buttons">
                <button type="button" className="button is-warning is-small" onClick={() => showJoinScreen(saved.code, true)}>
                    ▶ {t("Rejoin")}
                </button>
                <button
                    type="button"
                    className="button is-light is-small"
                    onClick={() => {
                        clearOnlineSave();
                        setGone(true);
                    }}
                >
                    {t("Forget it")}
                </button>
            </span>
        </div>
    );
}

// Which public game to drop into: the one closest to starting (the most players waiting), a fuller house first.
export function pickQuickGame(games: PublicGame[]): PublicGame | null {
    const open = games.filter((g) => g.players < g.size);
    if (open.length === 0) return null;
    return [...open].sort((a, b) => b.players - a.players || b.size - a.size || a.code.localeCompare(b.code))[0];
}

// "Quick play": straight into a public game that's waiting, without picking one.
export function QuickPlayButton(): JSX.Element {
    const [state, setState] = React.useState<"idle" | "looking" | "none" | "failed">("idle");
    const go = async () => {
        setState("looking");
        try {
            const game = pickQuickGame(await listPublicGames());
            if (!game) return setState("none");
            setState("idle");
            showJoinScreen(game.code, true);
        } catch (e) {
            setState("failed");
        }
    };
    return (
        <>
            <button type="button" className="button is-warning" disabled={state === "looking"} onClick={go}>
                ⚡ {state === "looking" ? t("Looking for a game…") : t("Quick play")}
            </button>
            {state === "none" && <small className="bbb-subtle">{t("No games waiting right now. Host one and anyone can join!")}</small>}
            {state === "failed" && <small className="bbb-subtle">{t("Couldn't reach the game server. Try again in a moment.")}</small>}
        </>
    );
}

function activity(prompt: Prompt): string {
    switch (prompt.kind) {
        case "compPlay":
            return `is playing the ${prompt.comp.name}`;
        case "tiebreak":
            return "is answering the tiebreaker";
        case "hideTiebreak":
            return "is hiding their veto card";
        case "social":
            return "is having their social time";
        case "alliance":
            return "is meeting with their alliances";
        case "hohRoom":
            return "is hearing people out in the HoH room";
        case "hohVisit":
            return "is deciding whether to go up to the HoH room";
        case "speech":
            return "is getting ready to speak";
        case "choose":
            return `is deciding: ${prompt.title}`;
        case "ownMoves":
        case "juryQuestion":
            return "is facing the jury";
        case "winePour":
        case "wineDrink":
            return "is making their move in Tainted Wine";
        case "memoryDuel":
            return "is turning over a card in the Memory Duel";
        default:
            return "is making a move";
    }
}

// Shown while several players decide at the same time, once this device's player has (or isn't asked).
export function WaitingOnPlayers(props: {
    session: NetSession;
    controller: PlayerModeController;
    title: string;
    waitingOn: number[];
    secret?: boolean; // who's still at it stays a secret (a tie for a secret Head of Household)
    children?: React.ReactNode; // shown below, e.g. a comp's standings so far
}) {
    useStatus(props.session); // re-render when people come and go
    const me = props.session.localPlayerId;
    if (props.secret)
        return (
            <Panel>
                <div className="bbb-handoff">
                    <div className="bbb-handoff-icon bbb-waiting-pulse">🕶️</div>
                    <Title>{props.title}</Title>
                    <Subtle>A tie is being settled, in secret. Who's in it stays a secret too…</Subtle>
                </div>
            </Panel>
        );
    return (
        <Panel>
            <div className="bbb-handoff">
                <div className="bbb-handoff-icon bbb-waiting-pulse">⏳</div>
                <Title>{props.title}</Title>
                <Subtle>Waiting for {props.waitingOn.length === 1 ? "one player" : `${props.waitingOn.length} players`}…</Subtle>
                <div className="bbb-waiting-on">
                    {props.waitingOn.map((id) => {
                        const hg = getById(props.controller.gameState, id);
                        const away = !props.session.isConnected(id);
                        return (
                            <span key={id} title={away ? `${hg.name} isn't connected: if they don't come back soon, a bot plays for them` : undefined}>
                                <img src={hg.imageURL} alt="" />
                                {id === me ? "You" : hg.name}
                                {away && " (away)"}
                            </span>
                        );
                    })}
                </div>
            </div>
            {props.children}
        </Panel>
    );
}

// Shown while another player makes a decision.
export function WaitingFor(props: { session: NetSession; controller: PlayerModeController; prompt: Prompt }) {
    useStatus(props.session); // re-render when people come and go
    const actor = actorOf(props.prompt);
    if (actor === null) return null;
    if (props.prompt.kind === "choose" && props.prompt.secretActor)
        return (
            <Panel>
                <div className="bbb-handoff">
                    <div className="bbb-handoff-icon bbb-waiting-pulse">🕶️</div>
                    <Title>{props.prompt.title}</Title>
                    <Subtle>Someone is deciding, in secret…</Subtle>
                </div>
            </Panel>
        );
    const hg = getById(props.controller.gameState, actor);
    const away = !props.session.isConnected(actor);
    return (
        <Panel>
            <div className="bbb-handoff">
                <div className="bbb-handoff-icon bbb-waiting-pulse">⏳</div>
                <img src={hg.imageURL} alt="" />
                <Title>{hg.name}</Title>
                <Subtle>{activity(props.prompt)}…</Subtle>
                {away && <Subtle>{hg.name} isn't connected right now. If they don't come back soon, a bot 🤖 takes over for them.</Subtle>}
            </div>
        </Panel>
    );
}
