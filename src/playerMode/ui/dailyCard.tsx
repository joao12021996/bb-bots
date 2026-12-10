import React from "react";
import {
    dailyBadges,
    dailyBest,
    dailyKey,
    dailyNumber,
    DailyResult,
    dailyResult,
    dailyShareText,
    DailyStanding,
    dailyStreak,
    msUntilNextDaily,
    standingText,
} from "../../career/daily";
import { relayHttp } from "../../analytics/analytics";
import { ordinal } from "../../career/career";
import { loadPref, savePref } from "../../prefs/prefs";
import { listSaves } from "../save/serialize";
import { t } from "../../i18n/i18n";
import { cartoonFor } from "../../cartoon/cartoon";
import { FaceEditor } from "./faceEditor";
import { decodeSeason, SharedSeason } from "../../career/seasonShare";
import { SeasonReplay } from "../../career/seasonReplay";

// How everyone who finished the day's season did, from the relay. Null until it answers, or if it can't.
function useStanding(key: string, finished: boolean): DailyStanding | null {
    const [standing, setStanding] = React.useState<DailyStanding | null>(null);
    React.useEffect(() => {
        if (!finished || typeof fetch !== "function") return;
        let live = true;
        fetch(`${relayHttp()}/daily?d=${key}`)
            .then((res) => (res.ok ? res.json() : null))
            .then((s) => {
                if (live && s && typeof s.total === "number" && s.places && typeof s.places === "object") setStanding(s);
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [key, finished]);
    return standing;
}

// The day's badges, and how you did against everyone else: how many finished in each place, yours marked.
export function DailyStandingView(props: { result: DailyResult; streak: number; standing: DailyStanding | null }): JSX.Element | null {
    const { result, standing } = props;
    const badges = dailyBadges(result, props.streak);
    const said = standing ? standingText(result.placement, standing) : null;
    const places = Array.from({ length: result.castSize }, (_, i) => i + 1);
    const most = standing ? Math.max(1, ...places.map((p) => standing.places[p] || 0)) : 1;
    if (badges.length === 0 && !said) return null;
    return (
        <div className="bbb-daily-standing">
            {badges.length > 0 && (
                <div className="bbb-daily-badges">
                    {badges.map((b) => (
                        <span key={b.label} className="tag is-warning is-light">
                            {b.emoji} {b.label}
                        </span>
                    ))}
                </div>
            )}
            {said && standing && (
                <>
                    <p>{said.line}</p>
                    <div className="bbb-daily-places" role="img" aria-label={`How everyone finished: ${places.map((p) => `${ordinal(p)}: ${standing.places[p] || 0}`).join(", ")}`}>
                        {places.map((p) => {
                            const n = standing.places[p] || 0;
                            const mine = p === result.placement;
                            return (
                                <div key={p} className={"bbb-daily-place" + (mine ? " is-mine" : "")} title={`${ordinal(p)}: ${n} ${n === 1 ? "player" : "players"}`}>
                                    <span className="bbb-daily-bar" style={{ height: `${Math.max(2, Math.round((n / most) * 48))}px` }} />
                                    <small>{mine ? "you" : p === 1 ? "👑" : p}</small>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}
        </div>
    );
}

function untilNext(ms: number): string {
    const minutes = Math.ceil(ms / 60000);
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

// The daily season: today's, to play or to pick back up; or today's result, to share.
// `onPlay` and `onResume` are wired by the start screen (left out at the end of a season: there's only a result).
// `onReview`: watch the finished season back (and read its story), from the start screen.
export function DailyCard(props: {
    onPlay?: (name: string, imageURL?: string) => void;
    onResume?: (id: string) => void;
    onReview?: (season: SharedSeason) => void;
}): JSX.Element | null {
    const key = dailyKey();
    const [name, setName] = React.useState(() => loadPref<string>("dailyName", ""));
    // your avatar: one you made (kept for next time), or the one your name gives you
    const [face, setFace] = React.useState(() => loadPref<string>("dailyFace", ""));
    const [editing, setEditing] = React.useState(false);
    const shownFace = face || cartoonFor(name.trim() || "You");
    const [copied, setCopied] = React.useState(false);
    const [, tick] = React.useState(0);
    React.useEffect(() => {
        const timer = setInterval(() => tick((n) => n + 1), 30000);
        return () => clearInterval(timer);
    }, []);
    const result = dailyResult(key);
    const season = React.useMemo(() => (result && result.season ? decodeSeason(result.season) : null), [result && result.season]); // eslint-disable-line react-hooks/exhaustive-deps
    const streak = dailyStreak(key);
    const best = dailyBest();
    const standing = useStanding(key, !!result);
    // today's season, still going on this device
    const going = !result && props.onResume ? listSaves().find((s) => s.daily === key) : undefined;

    const share = async () => {
        if (!result) return;
        const text = dailyShareText(result, streak);
        try {
            if (navigator.share) {
                await navigator.share({ text });
                return;
            }
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2500);
        } catch (e) {
            // the box below has the text, to copy by hand
        }
    };

    if (!result && !props.onPlay) return null;
    return (
        <div className="bbb-daily">
            <h3>
                📅 {t("Today's season")} <small className="bbb-subtle">#{dailyNumber(key)}</small>
            </h3>
            {result ? (
                <>
                    <p>
                        {result.won
                            ? t("You won today's season. Come back tomorrow for a new house.")
                            : t("You finished {place} of {n} today. Come back tomorrow for a new house.", { place: ordinal(result.placement), n: result.castSize })}
                    </p>
                    <pre className="bbb-daily-share">{dailyShareText(result, streak)}</pre>
                    <DailyStandingView result={result} streak={streak} standing={standing} />
                    <div className="bbb-daily-row">
                        <button type="button" className="button is-warning" onClick={share}>
                            {copied ? `✅ ${t("Copied")}` : `📤 ${t("Share your result")}`}
                        </button>
                        {season && props.onReview && (
                            <button type="button" className="button is-light" onClick={() => props.onReview!(season)}>
                                🎬 {t("Review the game")}
                            </button>
                        )}
                        <small className="bbb-subtle">
                            {t("Next season in {time}", { time: untilNext(msUntilNextDaily()) })}
                            {best.played > 1 && ` · ${t("{n} played", { n: best.played })} · ${t("{n} won", { n: best.wins })}`}
                        </small>
                    </div>
                </>
            ) : (
                <>
                    <p>
                        {t(
                            "One season a day, the same for everyone. You arrive weeks in: eight or fewer are left, the alliances are set, someone already can't stand you, and you might be on the block. How far can you get? Share your result and compare."
                        )}
                    </p>
                    {going ? (
                        <div className="bbb-daily-row">
                            <button type="button" className="button is-warning" onClick={() => props.onResume!(going.id)}>
                                ▶ {t("Carry on (week {week})", { week: going.week })}
                            </button>
                        </div>
                    ) : (
                        <form
                            className="bbb-daily-row"
                            onSubmit={(e) => {
                                e.preventDefault();
                                const clean = name.trim();
                                if (!clean) return;
                                savePref("dailyName", clean);
                                props.onPlay!(clean, face || undefined);
                            }}
                        >
                            <button
                                type="button"
                                className="bbb-daily-face"
                                title={t("Change your face")}
                                aria-label={t("Change your face")}
                                onClick={() => setEditing(!editing)}
                            >
                                <img src={shownFace} alt="" />
                                <span>✏️</span>
                            </button>
                            <input
                                className="input"
                                type="text"
                                maxLength={24}
                                aria-label={t("Your name")}
                                placeholder={t("Your name")}
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                            />
                            <button type="submit" className="button is-warning" disabled={!name.trim()}>
                                {t("Play today's season")}
                            </button>
                        </form>
                    )}
                    {editing && !going && (
                        <FaceEditor
                            original={{ name: name.trim() || "You", imageURL: cartoonFor(name.trim() || "You") }}
                            current={{ name: name.trim() || "You", imageURL: shownFace }}
                            onSave={(look) => {
                                setName(look.name);
                                savePref("dailyName", look.name);
                                // a photo upload is a blob: link that dies with the page: it isn't kept for next time
                                if (!look.imageURL.startsWith("blob:")) savePref("dailyFace", look.imageURL);
                                setFace(look.imageURL);
                                setEditing(false);
                            }}
                            onCancel={() => setEditing(false)}
                        />
                    )}
                    <small className="bbb-subtle">
                        {streak > 0 && `🔥 ${t("{n} days in a row", { n: streak })} · `}
                        {t("A new one in {time}", { time: untilNext(msUntilNextDaily()) })}
                    </small>
                </>
            )}
        </div>
    );
}

// At the end of the day's season: the result to share, and the season to watch back (and read its story), right there.
export function DailyGameOver(): JSX.Element | null {
    const [reviewing, setReviewing] = React.useState<SharedSeason | null>(null);
    if (reviewing) return <SeasonReplay season={reviewing} doneLabel={`← ${t("Back to the results")}`} onDone={() => setReviewing(null)} />;
    return <DailyCard onReview={setReviewing} />;
}
