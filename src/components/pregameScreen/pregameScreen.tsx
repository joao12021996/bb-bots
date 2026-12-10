import React from "react";
import { PlayerProfile } from "../../model";
import { HasText } from "../layout/text";
import { popularityMode } from "../../model/portraitDisplayMode";
import { cast$, displayMode$, pushToMainContentStream, switchSceneRelative } from "../../subjects/subjects";
import { Screens, showTutorial, TopbarLink } from "../topbar/topBar";
import { SeasonEditorPage } from "../seasonEditor/seasonEditorPage";
import { CastingScreen } from "../castingScreen/castingScreen";
import { dealNewCast, loadCast } from "../../cartoon/newCast";
import { castFromUrl } from "../../cartoon/castCode";
import { Tribe } from "../../model/tribe";
import { selectPlayer } from "../playerPortrait/selectedPortrait";
import { PlayerSetup, resumeSavedSeason, startDaily, watchBots } from "../../playerMode/ui/playerSetup";
import { CompTestMode } from "../../playerMode/ui/compTestMode";
import { hasSave, readOnlineSave } from "../../playerMode/save/serialize";
import { HostOnlineButton, joinCodeFromUrl, PublicGames, QuickPlayButton, RejoinBanner, showJoinScreen } from "../../playerMode/ui/onlineLobby";
import { t } from "../../i18n/i18n";
import { SavedSeasons } from "../../playerMode/ui/savedSeasons";
import { DailyCard } from "../../playerMode/ui/dailyCard";
import { RecentSeasons } from "../../playerMode/ui/recentSeasons";
import { decodeSeason, seasonFromUrl, storyFromUrl } from "../../career/seasonShare";
import { codeForShortId, shortIdFromUrl } from "../../career/shortLinks";
import { SeasonReplay } from "../../career/seasonReplay";
import { APP_NAME } from "../../playerMode/terms";
import { ensureProfile, ProfileBadge } from "../../playerMode/ui/profilePage";
import { profile$ } from "../../prefs/profile";

// An invite link (?join=CODE) opens the join screen, once.
let inviteHandled = false;

interface PregameScreenOptions {
    initialTribes?: Tribe[];
    currentTribes?: { [id: number]: Tribe };
    relationships?: { [id: number]: { [id: number]: number } }; // hero -> villain -> relationship
}

export interface PregameScreenProps {
    cast: PlayerProfile[];
    options?: PregameScreenOptions;
}

export class PregameScreen extends React.Component<PregameScreenProps, PregameScreenOptions> {
    constructor(props: PregameScreenProps) {
        super(props);
        this.state = cast$.value.options ? { ...cast$.value.options } : {};
    }

    public componentDidMount() {
        displayMode$.next(popularityMode);
        selectPlayer(null);
        this.setState({ ...cast$.value.options });
        const code = !inviteHandled && joinCodeFromUrl();
        const shared = !inviteHandled && castFromUrl();
        // a link to a season someone played: it plays back
        const watch = !inviteHandled ? seasonFromUrl() : null;
        const story = !!watch && storyFromUrl();
        // a short link to one: ask the relay for the season behind it
        const shortId = !inviteHandled && !watch ? shortIdFromUrl() : null;
        if (shortId) {
            const wantsStory = storyFromUrl();
            try {
                window.history.replaceState(null, "", window.location.pathname);
            } catch (e) {
                // fine: the link just stays in the address bar
            }
            codeForShortId(shortId).then((found) => {
                const season = found ? decodeSeason(found) : null;
                if (season) pushToMainContentStream(<SeasonReplay season={season} story={wantsStory} onDone={() => dealNewCast()} />, Screens.Ingame);
                else window.alert("That season link didn't open: it may have expired, or the server is busy. Try again in a little while.");
            });
        }
        if (watch) {
            try {
                window.history.replaceState(null, "", window.location.pathname);
            } catch (e) {
                // fine: the link just stays in the address bar
            }
            setTimeout(() => pushToMainContentStream(<SeasonReplay season={watch} story={story} onDone={() => dealNewCast()} />, Screens.Ingame), 0);
        }
        inviteHandled = true;
        if (shared) {
            // a shared cast link: that cast, ready to play
            try {
                window.history.replaceState(null, "", window.location.pathname);
            } catch (e) {
                // fine: the link just stays in the address bar
            }
            setTimeout(() => loadCast(shared.cast, shared.relationships), 0);
        }
        if (code) {
            try {
                window.history.replaceState(null, "", window.location.pathname);
            } catch (e) {
                // fine: the link just stays in the address bar
            }
            setTimeout(() => showJoinScreen(code, true), 0);
        }
    }

    public render() {
        const props = this.props;
        return (
            <HasText>
                <div className="bbb-hero">
                    <div className="bbb-hero-kicker">{t("Reality TV, simulated")}</div>
                    <h1>{APP_NAME}</h1>
                    <p>
                        {t(
                            "Build a cast, add twists, and watch the bots scheme, compete and vote each other out, or move into the house yourself and try to outlast them."
                        )}
                    </p>
                    <div className="bbb-hero-buttons">
                        <button className="button is-light bbb-hero-help" onClick={showTutorial}>
                            📖 {t("How to play")}
                        </button>
                        <ProfileBadge />
                    </div>
                </div>
                <RejoinBanner />
                <DailyCard
                    onPlay={(name, imageURL) => {
                        // the first time: the profile page, then today's season as whoever they said they are
                        const had = !!profile$.value;
                        ensureProfile((p) => (had ? startDaily(name, imageURL) : startDaily(p.name, p.imageURL)));
                    }}
                    onResume={(id) => resumeSavedSeason(id)}
                    onReview={(season) =>
                        pushToMainContentStream(<SeasonReplay season={season} doneLabel="← Back" onDone={() => dealNewCast()} />, Screens.Ingame)
                    }
                />
                <div className="bbb-modes">
                    <div className="bbb-mode-card">
                        <h3>📺 {t("Watch the bots")}</h3>
                        <p>{t("Every houseguest is a bot. Watch them socialize, scheme and compete, and see everything they do behind the scenes.")}</p>
                        {props.cast.length >= 4 ? (
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                                <button className="button is-primary" onClick={() => watchBots()}>
                                    {t("Start Game")}
                                </button>
                                <button
                                    className="button is-light"
                                    title={t("The original quick simulator: step through the season week by week, with the twists from the season editor.")}
                                    onClick={() => switchSceneRelative(1)}
                                >
                                    {t("Classic (with twists)")}
                                </button>
                            </div>
                        ) : props.cast.length > 0 ? (
                            <button className="button is-primary" onClick={() => switchSceneRelative(1)}>
                                {t("Start Game")}
                            </button>
                        ) : (
                            <button
                                className="button is-primary"
                                onClick={() => dealNewCast()}
                            >
                                {t("Deal a cast")}
                            </button>
                        )}
                    </div>
                    <div className="bbb-mode-card is-featured">
                        <h3>🎮 {t("Play as a houseguest")}</h3>
                        <p>{t("Socialize, form alliances, win comps on your phone or computer. Solo, or pass-and-play with friends on one device.")}</p>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            {props.cast.length > 2 ? (
                                <button
                                    className="button is-warning"
                                    onClick={() => ensureProfile(() => pushToMainContentStream(<PlayerSetup />, Screens.Ingame))}
                                >
                                    {t("Play now")}
                                </button>
                            ) : (
                                <button
                                    className="button is-warning"
                                    onClick={() => dealNewCast()}
                                >
                                    {t("Deal a cast first")}
                                </button>
                            )}
                            {hasSave() && (
                                <button className="button is-light" onClick={() => resumeSavedSeason()}>
                                    ▶ {t("Resume saved season")}
                                </button>
                            )}
                            <button
                                className="button is-light"
                                onClick={() => pushToMainContentStream(<CompTestMode cast={props.cast} />, Screens.Ingame)}
                            >
                                🧪 {t("Test a comp")}
                            </button>
                        </div>
                    </div>
                    <div className="bbb-mode-card is-featured">
                        <h3>🌐 {t("Play online with friends")}</h3>
                        <p>
                            {t(
                                "Everyone on their own phone or computer, from anywhere. Host a game and share the code: the house starts full of bots, and every friend who joins takes one's place."
                            )}
                        </p>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            {props.cast.length >= 4 ? (
                                <HostOnlineButton />
                            ) : (
                                <button
                                    className="button is-warning"
                                    onClick={() => dealNewCast()}
                                >
                                    {t("Deal a cast first")}
                                </button>
                            )}
                            <QuickPlayButton />
                            <button className="button is-light" onClick={() => showJoinScreen()}>
                                {readOnlineSave() ? t("Join or rejoin a game") : t("Join a game")}
                            </button>
                        </div>
                    </div>
                </div>
                <SavedSeasons onResume={(id) => resumeSavedSeason(id)} />
                <RecentSeasons
                    onReview={(season) =>
                        pushToMainContentStream(<SeasonReplay season={season} doneLabel="← Back" onDone={() => dealNewCast()} />, Screens.Ingame)
                    }
                />
                <p className="bbb-steps">
                    <TopbarLink
                        onClick={() => {
                            dealNewCast();
                        }}
                    >
                        {t("Deal a new cast")}
                    </TopbarLink>{" "}
                    {t("of cartoon houseguests, or")}{" "}
                    <TopbarLink
                        onClick={() => {
                            pushToMainContentStream(<CastingScreen cast={[]} />, Screens.Casting);
                        }}
                    >
                        {t("upload your own")}
                    </TopbarLink>
                    {t(", then")}{" "}
                    <TopbarLink
                        onClick={() => {
                            pushToMainContentStream(<SeasonEditorPage />, Screens.Season);
                        }}
                    >
                        {t("add twists")}
                    </TopbarLink>
                    .
                </p>
                <PublicGames />
            </HasText>
        );
    }
}
