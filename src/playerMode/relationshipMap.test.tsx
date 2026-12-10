import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { MutableGameState } from "../model";
import { newPlayerSave, PlayerModeController } from "./playerModeController";
import { newGame } from "./testing";
import { createAlliance } from "./social/alliances";
import { setRelationship } from "./social/relationships";
import { RelationshipMapView } from "./ui/relationshipMap";
import { MAP_MIN_ALL, sidesOf } from "./ui/relationshipMapData";

function controllerWith(watching: boolean) {
    const save = newPlayerSave(newGame(8), watching ? [] : [0], undefined, undefined, { seed: 5 });
    save.watching = watching || undefined;
    const c = new PlayerModeController(save);
    const gs = c.gameState as unknown as MutableGameState;
    gs.houseguests.forEach((a) => gs.houseguests.forEach((b) => a.id < b.id && setRelationship(gs, a.id, b.id, 0)));
    setRelationship(gs, 1, 2, 0.7);
    setRelationship(gs, 3, 4, -0.6);
    setRelationship(gs, 0, 5, 0.5);
    setRelationship(gs, 5, 6, 0.05); // too weak to draw
    createAlliance(gs, c.book, [1, 2, 3], "Secret Squad");
    return c;
}

describe("the relationship map", () => {
    it("watching: every relationship that's more than lukewarm, and every alliance", () => {
        const map = controllerWith(true).relationshipMap(null);
        expect(map.everything).toBe(true);
        expect(map.nodes.length).toBe(8);
        map.edges.forEach((e) => expect(Math.abs(e.value)).toBeGreaterThanOrEqual(MAP_MIN_ALL));
        const pair = (a: number, b: number) => map.edges.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
        expect(pair(3, 4)!.value).toBeLessThan(0);
        expect(pair(5, 6)).toBeUndefined();
        expect(map.alliances.map((a) => a.name)).toEqual(["Secret Squad"]);
        expect(sidesOf(map, 3).odds).toContain(4);
    });

    it("a player sees only what they know: how people feel about them, and alliances they're in or overheard", () => {
        const c = controllerWith(false);
        const map = c.relationshipMap(0);
        expect(map.everything).toBe(false);
        expect(map.viewerId).toBe(0);
        map.edges.forEach((e) => expect(e.a === 0 || e.b === 0).toBe(true)); // nothing between the others
        expect(map.alliances).toEqual([]);
        // once they overhear the alliance, its members show as allies
        c.state.overheard = { 0: [c.book.alliances[0].id] };
        const after = c.relationshipMap(0);
        expect(after.alliances.map((a) => a.name)).toEqual(["Secret Squad"]);
        expect(after.edges.filter((e) => e.kind === "ally").length).toBe(3);
        // a showmance is public knowledge
        c.showmances.push({ a: 6, b: 7, week: 1 } as any);
        expect(c.relationshipMap(0).edges.some((e) => e.kind === "showmance")).toBe(true);
    });

    it("draws the house: tap someone to see their side, pick an alliance, or read it as a list", () => {
        const map = controllerWith(true).relationshipMap(null);
        const div = document.createElement("div");
        document.body.appendChild(div);
        act(() => {
            ReactDOM.render(<RelationshipMapView map={map} />, div);
        });
        expect(div.querySelectorAll(".bbb-map-node").length).toBe(8);
        expect(div.querySelectorAll("line.bbb-map-foe").length).toBeGreaterThan(0);
        const node = div.querySelectorAll(".bbb-map-node")[3] as SVGGElement;
        act(() => {
            node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });
        expect(div.querySelector(".bbb-map-tip")!.textContent).toContain("At odds with");
        const chip = Array.from(div.querySelectorAll("button")).find((b) => /Secret Squad/.test(b.textContent || ""))!;
        act(() => chip.click());
        expect(div.querySelector(".bbb-map-tip")).toBeNull();
        const list = Array.from(div.querySelectorAll("button")).find((b) => /list/.test(b.textContent || ""))!;
        act(() => list.click());
        expect(div.querySelector(".bbb-map-list")!.textContent).toContain("close with");
        ReactDOM.unmountComponentAtNode(div);
        div.remove();
    });
});
