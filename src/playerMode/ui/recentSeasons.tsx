import React from "react";
import { forgetRecent, loadRecent, RecentSeason } from "../../career/recentSeasons";
import { decodeSeason, SharedSeason } from "../../career/seasonShare";
import { ordinal } from "../../career/career";
import { t } from "../../i18n/i18n";
import { ago } from "./savedSeasons";

// The last few seasons finished on this device: watch one back, and read its story from there.
export function RecentSeasons(props: { onReview: (season: SharedSeason) => void }): JSX.Element | null {
    const [list, setList] = React.useState<RecentSeason[]>(() => loadRecent());
    if (list.length === 0) return null;
    return (
        <div className="bbb-saves">
            <h3>📼 {t("Your recent seasons")}</h3>
            {list.map((r) => {
                const about = r.you
                    ? r.you.placement === 1
                        ? t("{name} won", { name: r.you.name })
                        : t("{name} finished {place} of {n}", { name: r.you.name, place: ordinal(r.you.placement), n: r.castSize })
                    : t("{name} won", { name: r.winner || "?" });
                return (
                    <div key={r.key} className="bbb-save-row">
                        <span className="bbb-save-noimage" aria-hidden="true">
                            {r.you && r.you.placement === 1 ? "🏆" : r.watched ? "📺" : r.online ? "🌐" : "🏠"}
                        </span>
                        <div className="bbb-save-about">
                            <b>{about}</b>
                            <div className="bbb-subtle">
                                {t("{n} houseguests", { n: r.castSize })}
                                {r.watched ? ` · ${t("watched")}` : r.online ? ` · ${t("online")}` : ""} · {ago(r.when)}
                            </div>
                        </div>
                        <div className="bbb-save-buttons">
                            <button
                                className="button is-small is-warning"
                                onClick={() => {
                                    const season = decodeSeason(r.season);
                                    if (season) props.onReview(season);
                                }}
                            >
                                🎬 {t("Review")}
                            </button>
                            <button
                                className="button is-small is-light"
                                aria-label={t("Remove")}
                                title={t("Remove")}
                                onClick={() => {
                                    forgetRecent(r.key);
                                    setList(loadRecent());
                                }}
                            >
                                ✕
                            </button>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
