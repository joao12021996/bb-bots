import React from "react";
import { t } from "../../i18n/i18n";
import { GAMES, SITE_GROUPS, SiteLink } from "./siteLinks";

// A button that opens a small panel of links. Closes on Escape or a click outside it.
function LinkMenu(props: { label: string; links: SiteLink[]; className: string }): JSX.Element {
    const [open, setOpen] = React.useState(false);
    const ref = React.useRef<HTMLSpanElement>(null);
    React.useEffect(() => {
        if (!open) return;
        const outside = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
        document.addEventListener("mousedown", outside);
        return () => document.removeEventListener("mousedown", outside);
    }, [open]);
    return (
        <span className={`bbb-settings ${props.className}`} ref={ref} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
            <button type="button" className="bbb-nav-button" aria-expanded={open} onClick={() => setOpen(!open)}>
                {props.label} ▾
            </button>
            {open && (
                <div className="bbb-settings-panel bbb-other-games-panel" role="menu" aria-label={props.label}>
                    {props.links.map((g) => (
                        <a key={g.name} className="bbb-other-game" role="menuitem" href={g.url}>
                            <b>
                                {g.emoji} {g.name}
                            </b>
                            <small className="bbb-subtle">{t(g.blurb)}</small>
                        </a>
                    ))}
                </div>
            )}
        </span>
    );
}

// Top bar: "Other games".
export function OtherGamesMenu(): JSX.Element {
    return <LinkMenu label={`🕹️ ${t("Other games")}`} links={GAMES} className="bbb-other-games" />;
}

// Footer: Cycling, Simulators, Games and More, everything else on spotlegame.co.uk. Their panels open upwards.
export function SiteMenus(): JSX.Element {
    return (
        <>
            {SITE_GROUPS.map((g) => (
                <React.Fragment key={g.name}>
                    <span aria-hidden="true"> · </span>
                    <LinkMenu label={t(g.name)} links={g.links} className="bbb-footer-menu" />
                </React.Fragment>
            ))}
        </>
    );
}
