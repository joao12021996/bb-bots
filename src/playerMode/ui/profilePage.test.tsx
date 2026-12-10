import React from "react";
import "../../model"; // first: the app loads the model before the screens
import ReactDOM from "react-dom";
import { act as syncAct } from "react-dom/test-utils";
import { renderToStaticMarkup } from "react-dom/server";
import { ensureProfile, ProfileBadge, ProfilePage } from "./profilePage";
import { loadProfile, profile$, saveProfile } from "../../prefs/profile";
import { loadPref } from "../../prefs/prefs";
import { mainContentStream$ } from "../../subjects/subjects";
import { dealNewCast } from "../../cartoon/newCast";
import { PlayerSetup } from "./playerSetup";

// the installed types only know the sync form; the async one is there at runtime
const act = (syncAct as unknown) as (cb: () => void | Promise<void>) => Promise<void>;

const reset = () => {
    window.localStorage.clear();
    profile$.next(null);
};

describe("the profile", () => {
    beforeEach(reset);
    afterAll(reset);

    it("opens the first time a game starts, and the game goes ahead once it's saved", async () => {
        const home = <div>home</div>;
        mainContentStream$.next(home);
        const started: string[] = [];
        ensureProfile((p) => started.push(p.name));
        expect(started).toEqual([]);
        const page = mainContentStream$.value;
        expect(page.type).toBe(ProfilePage);
        expect(renderToStaticMarkup(page)).toContain("Who&#x27;s moving in?");

        // no name: it asks for one, and nothing starts
        const div = document.createElement("div");
        document.body.appendChild(div);
        await act(() => {
            ReactDOM.render(page, div);
        });
        const save = () => Array.from(div.querySelectorAll("button")).find((b) => b.textContent === "Save and play")!;
        await act(async () => {
            save().click();
        });
        expect(div.textContent).toContain("Pick a name first.");
        expect(started).toEqual([]);

        // a name: saved, and the game starts as them
        const input = div.querySelector("input[type=text]") as HTMLInputElement;
        await act(() => {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
            setter.call(input, "Robin");
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await act(async () => {
            save().click();
        });
        expect(started).toEqual(["Robin"]);
        expect(loadProfile()!.name).toBe("Robin");
        expect(loadPref("dailyName", "")).toBe("Robin"); // the daily starts from it too
        ReactDOM.unmountComponentAtNode(div);
        div.remove();

        // from then on, games start straight away
        mainContentStream$.next(home);
        ensureProfile((p) => started.push(p.name));
        expect(started).toEqual(["Robin", "Robin"]);
        expect(mainContentStream$.value).toBe(home);
    });

    it("'Not now' goes back to where they were, and nothing starts", () => {
        const home = <div>home</div>;
        mainContentStream$.next(home);
        let started = false;
        ensureProfile(() => (started = true));
        const page = mainContentStream$.value;
        page.props.onCancel();
        expect(mainContentStream$.value).toBe(home);
        expect(started).toBe(false);
        expect(loadProfile()).toBeNull();
    });

    it("the start screen badge shows who they are, and a season starts with them as Player 1", () => {
        expect(renderToStaticMarkup(<ProfileBadge />)).toContain("Set up your profile");
        saveProfile({ name: "Robin", imageURL: "" });
        expect(renderToStaticMarkup(<ProfileBadge />)).toContain("Robin");
        dealNewCast(false);
        const html = renderToStaticMarkup(<PlayerSetup />);
        expect(html).toMatch(/Player 1<\/b>: Robin/);
    });
});
