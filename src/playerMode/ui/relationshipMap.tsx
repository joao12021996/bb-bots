import React from "react";
import { listNames } from "../../utils/listStrings";
import { MapEdge, RelationshipMap, sidesOf } from "./relationshipMapData";

// The relationship map: the houseguests in a ring (a player's own map has them in the middle), with a line for
// every relationship that's more than lukewarm. Blue and solid: friendly. Red and dashed: hostile (dashed, so it
// reads without colour too). Thicker is stronger. Hover or tap someone to see just their lines; pick an alliance
// to see just its members. There's a list view too.

const SIZE = 420;
const C = SIZE / 2;
const RING = 165;
const R = 19; // a portrait's radius

export function RelationshipMapView(props: { map: RelationshipMap }) {
    const { map } = props;
    const [focus, setFocus] = React.useState<number | null>(null);
    const [alliance, setAlliance] = React.useState<number | null>(null);
    const [asList, setAsList] = React.useState(false);
    const name = (id: number) => (id === map.viewerId ? "You" : (map.nodes.find((n) => n.id === id) || { name: "?" }).name);

    // where everyone sits
    const pos = React.useMemo(() => {
        const at: { [id: number]: { x: number; y: number } } = {};
        const ring = map.nodes.filter((n) => n.id !== map.viewerId);
        ring.forEach((n, i) => {
            const angle = (2 * Math.PI * i) / ring.length - Math.PI / 2;
            at[n.id] = { x: C + RING * Math.cos(angle), y: C + RING * Math.sin(angle) };
        });
        if (map.viewerId !== null) at[map.viewerId] = { x: C, y: C };
        return at;
    }, [map]);

    const members = alliance === null ? null : (map.alliances.find((a) => a.id === alliance) || { memberIds: [] }).memberIds;
    const lit = (e: MapEdge) => {
        if (members) return members.includes(e.a) && members.includes(e.b);
        if (focus !== null) return e.a === focus || e.b === focus;
        return true;
    };
    const nodeLit = (id: number) => {
        if (members) return members.includes(id);
        if (focus !== null) return id === focus || map.edges.some((e) => lit(e) && (e.a === id || e.b === id));
        return true;
    };
    const focused = focus !== null ? sidesOf(map, focus) : null;

    if (map.nodes.length < 2) return null;
    return (
        <div className="bbb-map">
            {map.alliances.length > 0 && (
                <div className="bbb-map-filters" role="group" aria-label="Show an alliance">
                    <button type="button" className={`bbb-chip${alliance === null ? " is-on" : ""}`} onClick={() => setAlliance(null)}>
                        Everyone
                    </button>
                    {map.alliances.map((a) => (
                        <button
                            key={a.id}
                            type="button"
                            className={`bbb-chip${alliance === a.id ? " is-on" : ""}`}
                            onClick={() => {
                                setFocus(null);
                                setAlliance(alliance === a.id ? null : a.id);
                            }}
                        >
                            🤝 {a.name}
                        </button>
                    ))}
                </div>
            )}
            {asList ? (
                <ul className="bbb-map-list">
                    {map.nodes.map((n) => {
                        const s = sidesOf(map, n.id);
                        return (
                            <li key={n.id}>
                                <b>{name(n.id)}</b>
                                {s.close.length > 0 && <> · 💙 close with {listNames(s.close.map(name))}</>}
                                {s.odds.length > 0 && <> · 💢 at odds with {listNames(s.odds.map(name))}</>}
                                {s.close.length === 0 && s.odds.length === 0 && <span className="bbb-subtle"> · nothing strong either way</span>}
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <div className="bbb-map-plot">
                    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="Relationship map" onMouseLeave={() => setFocus(null)}>
                        <defs>
                            <clipPath id="bbb-map-face">
                                <circle cx={0} cy={0} r={R} />
                            </clipPath>
                        </defs>
                        {map.edges.map((e) => {
                            const p = pos[e.a];
                            const q = pos[e.b];
                            if (!p || !q) return null;
                            const strength = Math.min(1, Math.abs(e.value));
                            const on = lit(e);
                            const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
                            return (
                                <g key={`${e.a}-${e.b}`} opacity={on ? 0.35 + 0.6 * strength : 0.06}>
                                    <line
                                        x1={p.x}
                                        y1={p.y}
                                        x2={q.x}
                                        y2={q.y}
                                        className={e.value < 0 ? "bbb-map-foe" : "bbb-map-friend"}
                                        strokeWidth={1 + 3 * strength}
                                        strokeDasharray={e.value < 0 ? "6 4" : e.kind === "ally" ? "1 4" : undefined}
                                        strokeLinecap="round"
                                    >
                                        <title>{edgeTitle(e, name)}</title>
                                    </line>
                                    {(e.kind === "showmance" || e.kind === "feud") && on && (
                                        <text x={mid.x} y={mid.y + 5} textAnchor="middle" fontSize={14}>
                                            {e.kind === "showmance" ? "💕" : "⚡"}
                                        </text>
                                    )}
                                </g>
                            );
                        })}
                        {map.nodes.map((n) => {
                            const p = pos[n.id];
                            if (!p) return null;
                            const on = nodeLit(n.id);
                            return (
                                <g
                                    key={n.id}
                                    transform={`translate(${p.x},${p.y})`}
                                    opacity={on ? 1 : 0.3}
                                    className="bbb-map-node"
                                    onMouseEnter={() => alliance === null && setFocus(n.id)}
                                    onClick={() => {
                                        setAlliance(null);
                                        setFocus(focus === n.id ? null : n.id);
                                    }}
                                >
                                    {/* a bigger target than the portrait */}
                                    <circle r={R + 8} fill="transparent" />
                                    <circle r={R + 2} className={`bbb-map-ring${focus === n.id ? " is-focus" : ""}`} />
                                    {n.imageURL ? (
                                        <image href={n.imageURL} x={-R} y={-R} width={2 * R} height={2 * R} clipPath="url(#bbb-map-face)" />
                                    ) : (
                                        <circle r={R} className="bbb-map-blank" />
                                    )}
                                    <text y={R + 14} textAnchor="middle" className="bbb-map-name">
                                        {name(n.id)}
                                    </text>
                                </g>
                            );
                        })}
                    </svg>
                    {focused && focus !== null && (
                        <div className="bbb-map-tip" role="status">
                            <b>{name(focus)}</b>
                            <div>{focused.close.length > 0 ? <>💙 Close with {listNames(focused.close.map(name))}</> : "💙 Nobody close"}</div>
                            <div>{focused.odds.length > 0 ? <>💢 At odds with {listNames(focused.odds.map(name))}</> : "💢 Nobody they're at odds with"}</div>
                        </div>
                    )}
                </div>
            )}
            <div className="bbb-map-legend">
                <span>
                    <svg width="28" height="8" aria-hidden="true">
                        <line x1="2" y1="4" x2="26" y2="4" className="bbb-map-friend" strokeWidth="3" strokeLinecap="round" />
                    </svg>{" "}
                    friendly
                </span>
                <span>
                    <svg width="28" height="8" aria-hidden="true">
                        <line x1="2" y1="4" x2="26" y2="4" className="bbb-map-foe" strokeWidth="3" strokeDasharray="6 4" strokeLinecap="round" />
                    </svg>{" "}
                    hostile
                </span>
                {!map.everything && (
                    <span>
                        <svg width="28" height="8" aria-hidden="true">
                            <line x1="2" y1="4" x2="26" y2="4" className="bbb-map-friend" strokeWidth="3" strokeDasharray="1 4" strokeLinecap="round" />
                        </svg>{" "}
                        allies
                    </span>
                )}
                <span>💕 showmance · ⚡ feud · thicker = stronger</span>
                <button type="button" className="button is-small is-light" onClick={() => setAsList(!asList)}>
                    {asList ? "🕸️ Show the map" : "📋 Show as a list"}
                </button>
            </div>
            {!map.everything && <p className="bbb-subtle bbb-map-note">Only what you know: how people seem to feel about you, alliances you know about, and what the whole house can see.</p>}
        </div>
    );
}

function edgeTitle(e: MapEdge, name: (id: number) => string): string {
    const pair = `${name(e.a)} and ${name(e.b)}`;
    if (e.kind === "showmance") return `${pair}: a showmance`;
    if (e.kind === "feud") return `${pair}: a feud`;
    if (e.kind === "ally") return `${pair}: in an alliance`;
    const v = e.value;
    return `${pair}: ${v > 0.6 ? "very close" : v > 0.3 ? "friends" : v > 0 ? "friendly" : v > -0.3 ? "a bit cold" : v > -0.6 ? "don't get along" : "can't stand each other"}`;
}
