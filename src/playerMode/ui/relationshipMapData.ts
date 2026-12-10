// The relationship map's data (see ControllerHouse.relationshipMap, and relationshipMap.tsx to draw it).

export const MAP_MIN = 0.15; // weaker than this, either way, and there's no line
export const MAP_MIN_ALL = 0.3; // watching, with every pair in the house: only the strong ones, or it's a hairball

export interface MapEdge {
    a: number;
    b: number;
    value: number; // -1 (can't stand each other) to 1 (close)
    // feel: how they feel; ally: in an alliance together (all a player knows); showmance; feud (blew up, not made up)
    kind: "feel" | "ally" | "showmance" | "feud";
}

export interface RelationshipMap {
    nodes: { id: number; name: string; imageURL: string }[];
    edges: MapEdge[];
    alliances: { id: number; name: string; memberIds: number[] }[];
    everything: boolean; // watching: the whole truth
    viewerId: number | null; // a player's own map: centred on them
}

// How someone reads, for the hover and the list: who they're close with, and who they're at odds with.
export function sidesOf(map: RelationshipMap, id: number): { close: number[]; odds: number[] } {
    const mine = map.edges.filter((e) => e.a === id || e.b === id);
    const other = (e: MapEdge) => (e.a === id ? e.b : e.a);
    const byStrength = (x: MapEdge, y: MapEdge) => Math.abs(y.value) - Math.abs(x.value);
    return {
        close: mine.filter((e) => e.value > 0).sort(byStrength).map(other),
        odds: mine.filter((e) => e.value < 0).sort(byStrength).map(other),
    };
}
