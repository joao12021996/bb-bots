import React from "react";
import ReactDOM from "react-dom";
import { encodeSeason, seasonLink, SharedSeason } from "./seasonShare";
import { SeasonStory, StoryChapter, writeStory } from "./seasonStory";
import { ordinal } from "./career";

// The season's story, as a book: a cover with the whole cast, a chapter a week, the finale and the numbers. It
// opens over everything else, and prints as one (Save as PDF prints just the story, a chapter to a page).

// the book's typefaces, fetched the first time a story opens (nobody else needs them)
function loadStoryFonts() {
    try {
        if (document.getElementById("bbb-story-fonts")) return;
        const link = document.createElement("link");
        link.id = "bbb-story-fonts";
        link.rel = "stylesheet";
        link.href = "https://fonts.googleapis.com/css2?family=Archivo:wght@500;800;900&family=Newsreader:ital,opsz,wght@0,6..72,400;1,6..72,400&display=swap";
        document.head.appendChild(link);
    } catch (e) {
        // no fonts: the fallbacks read fine
    }
}

export function storyLink(season: SharedSeason): string {
    return `${seasonLink(encodeSeason(season))}&story=1`;
}

function Portrait(props: { season: SharedSeason; id: number; crown?: boolean; out?: boolean; size?: "big" | "small" }) {
    const hg = props.season.cast[props.id];
    if (!hg) return null;
    return (
        <span className={`bbb-story-face${props.size ? ` is-${props.size}` : ""}${props.out ? " is-out" : ""}${props.crown ? " is-crowned" : ""}`}>
            {props.crown && (
                <span className="bbb-story-crown" aria-hidden="true">
                    👑
                </span>
            )}
            <img src={hg.imageURL} alt={hg.name} />
        </span>
    );
}

// the week, drawn: the HoH up top, the final block on its chairs, whoever left stamped
function Stage(props: { season: SharedSeason; chapter: StoryChapter }) {
    const { season, chapter } = props;
    const name = (id: number) => (season.cast[id] ? season.cast[id].name : "");
    return (
        <div className="bbb-story-stage" aria-hidden="true">
            {chapter.hoh !== undefined && (
                <div className="bbb-story-hoh">
                    <Portrait season={season} id={chapter.hoh} crown size="big" />
                    <b>{name(chapter.hoh)}</b>
                    <small>Head of Household</small>
                </div>
            )}
            <div className="bbb-story-chairs">
                {chapter.noms.map((id) => {
                    const out = chapter.evicted.includes(id);
                    return (
                        <div key={id} className="bbb-story-chair">
                            <Portrait season={season} id={id} out={out} />
                            {out && <span className="bbb-story-stamp">Evicted</span>}
                            <b>{name(id)}</b>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function Scoreboard(props: { season: SharedSeason; chapter: StoryChapter }) {
    const { season, chapter } = props;
    if (chapter.comps.length === 0) return null;
    const name = (id: number) => (season.cast[id] ? season.cast[id].name : "");
    return (
        <div className="bbb-story-scores">
            {chapter.comps.map((c, i) => (
                <div key={i} className="bbb-story-score">
                    <div className="bbb-story-score-title">
                        {c.emoji} {c.name || c.title}
                        <small>{c.title.replace(/ competition$/i, "")}</small>
                    </div>
                    <ol>
                        {c.order.slice(0, 3).map((id, j) => (
                            <li key={id}>
                                <span>{name(id)}</span>
                                {c.scores[j] && <em>{c.scores[j]}</em>}
                            </li>
                        ))}
                    </ol>
                </div>
            ))}
        </div>
    );
}

function Book(props: { season: SharedSeason; story: SeasonStory }) {
    const { season, story } = props;
    const name = (id: number) => (season.cast[id] ? season.cast[id].name : "");
    const leftIn = (id: number) => {
        const k = season.weeks.findIndex((w) => w.evicted.includes(id));
        return k >= 0 ? `Week ${(season.story && season.story.weekNos[k]) || k + 1}` : "";
    };
    const tag = (id: number) =>
        id === season.winner ? "Winner" : id === season.runnerUp ? "Runner-up" : leftIn(id) || `${ordinal(season.placements[id])} place`;
    return (
        <article className="bbb-story">
            <header className="bbb-story-cover">
                <h1>{story.title}</h1>
                <p className="bbb-story-sub">{story.subtitle}</p>
                <div className="bbb-story-wall">
                    {story.rows
                        .slice()
                        .sort((a, b) => a.id - b.id)
                        .map((r) => (
                            <div key={r.id} className={"bbb-story-tile" + (r.id === season.winner ? " is-winner" : "")}>
                                <Portrait season={season} id={r.id} crown={r.id === season.winner} out={r.id !== season.winner && r.id !== season.runnerUp} />
                                <b>{name(r.id)}</b>
                                <span>{tag(r.id)}</span>
                            </div>
                        ))}
                </div>
                {story.facts.length > 0 && (
                    <div className="bbb-story-facts">
                        {story.facts.map((f) => (
                            <div key={f.label}>
                                <strong>{f.value}</strong>
                                <span>{f.label}</span>
                            </div>
                        ))}
                    </div>
                )}
            </header>
            {story.chapters.map((c) => (
                <section key={c.key} className={"bbb-story-chapter" + (c.key === "finale" ? " is-finale" : "")} id={`story-${c.key}`}>
                    <div className="bbb-story-art">
                        {c.key === "finale" && season.winner !== undefined ? (
                            <div className="bbb-story-hoh">
                                <Portrait season={season} id={season.winner} crown size="big" />
                                <b>{name(season.winner)}</b>
                                <small>Winner</small>
                            </div>
                        ) : (
                            <Stage season={season} chapter={c} />
                        )}
                        <Scoreboard season={season} chapter={c} />
                    </div>
                    <div className="bbb-story-text">
                        <div className="bbb-story-label">{c.label}</div>
                        <h2>{c.title}</h2>
                        {c.paragraphs.map((p, i) => (
                            <p key={i}>{p}</p>
                        ))}
                        {c.quotes.length > 0 && (
                            <ul className="bbb-story-quotes">
                                {c.quotes.map((q, i) => (
                                    <li key={i}>
                                        “{q.text}”<cite>{name(q.id)}, in the diary room</cite>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </section>
            ))}
            <section className="bbb-story-chapter bbb-story-numbers">
                <div className="bbb-story-text is-wide">
                    <div className="bbb-story-label">The numbers</div>
                    <h2>Who won what</h2>
                    <div className="bbb-story-table">
                        <table>
                            <thead>
                                <tr>
                                    <th>Houseguest</th>
                                    <th className="n">Place</th>
                                    <th className="n">HoH</th>
                                    <th className="n">Veto</th>
                                    <th className="n">Comps won</th>
                                    <th className="n">On the block</th>
                                </tr>
                            </thead>
                            <tbody>
                                {story.rows.map((r) => (
                                    <tr key={r.id} className={season.players.includes(r.id) ? "is-player" : ""}>
                                        <td>{name(r.id)}</td>
                                        <td className="n">{ordinal(r.placement)}</td>
                                        <td className="n">{r.hoh}</td>
                                        <td className="n">{r.veto}</td>
                                        <td className="n">{r.wins}</td>
                                        <td className="n">{r.block}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </section>
        </article>
    );
}

// The story over the whole page, with its link to share and a PDF to save.
export function SeasonStoryView(props: { season: SharedSeason; onClose: () => void }): JSX.Element {
    const { season } = props;
    const story = React.useMemo(() => writeStory(season), [season]);
    const [shared, setShared] = React.useState<"idle" | "copied" | "show">("idle");
    const link = React.useMemo(() => storyLink(season), [season]);
    const close = React.useRef(props.onClose);
    close.current = props.onClose;
    React.useEffect(() => {
        document.body.classList.add("bbb-story-open");
        const esc = (e: KeyboardEvent) => e.key === "Escape" && close.current();
        window.addEventListener("keydown", esc);
        loadStoryFonts();
        return () => {
            document.body.classList.remove("bbb-story-open");
            window.removeEventListener("keydown", esc);
        };
    }, []);
    const share = async () => {
        try {
            const nav = navigator as any;
            if (nav.share) {
                await nav.share({ title: story.title, url: link });
                return;
            }
            await navigator.clipboard.writeText(link);
            setShared("copied");
            setTimeout(() => setShared("idle"), 2500);
        } catch (e) {
            setShared("show"); // no sharing, no clipboard: the link to copy by hand
        }
    };
    const pdf = () => {
        try {
            window.print();
        } catch (e) {
            // no printing here: nothing to do
        }
    };
    return ReactDOM.createPortal(
        <div className="bbb-story-overlay" role="dialog" aria-modal="true" aria-label={story.title}>
            <div className="bbb-story-bar">
                <button type="button" className="button is-small is-warning" onClick={share}>
                    {shared === "copied" ? "✅ Link copied" : "🔗 Share story link"}
                </button>
                <button type="button" className="button is-small is-light" onClick={pdf} title="Opens the print window: choose Save as PDF">
                    🖨️ Save as PDF
                </button>
                <button type="button" className="button is-small is-light" onClick={props.onClose}>
                    ✕ Close
                </button>
                {shared === "show" && (
                    <input className="input is-small" type="text" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="The link to this story" />
                )}
            </div>
            <Book season={season} story={story} />
        </div>,
        document.body
    );
}

// The button that opens the story.
export function CreateStoryButton(props: { season: SharedSeason; label?: string; startOpen?: boolean }): JSX.Element {
    const [open, setOpen] = React.useState(!!props.startOpen);
    return (
        <>
            <button type="button" className="button is-warning" onClick={() => setOpen(true)}>
                {props.label || "📖 Create story"}
            </button>
            {open && <SeasonStoryView season={props.season} onClose={() => setOpen(false)} />}
        </>
    );
}
