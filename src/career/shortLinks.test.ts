import { codeForShortId, linkToShare, shortenCode, shortIdFromUrl, shortLink } from "./shortLinks";

describe("short links", () => {
    const realFetch = (global as any).fetch;
    afterEach(() => ((global as any).fetch = realFetch));

    it("asks the relay for a short id, and falls back to the long link when it can't", async () => {
        const calls: string[] = [];
        (global as any).fetch = jest.fn(async (url: string, init: any) => {
            calls.push(`${init && init.method ? init.method : "GET"} ${url}`);
            return { ok: true, json: async () => ({ id: "Ab3dE9xYz1" }), text: async () => "S1code" };
        });
        expect(await shortenCode("S1code")).toBe("Ab3dE9xYz1");
        expect(await shortenCode("S1code")).toBe("Ab3dE9xYz1"); // once per page load
        expect(calls).toEqual(["POST https://api.spotlegame.co.uk/bb-relay/s"]);
        expect(await linkToShare("S1code", "long", true)).toBe(shortLink("Ab3dE9xYz1", true));
        expect(shortLink("Ab3dE9xYz1", true)).toMatch(/\?s=Ab3dE9xYz1&story=1$/);
        expect(await codeForShortId("Ab3dE9xYz1")).toBe("S1code");
        expect(await codeForShortId("../etc")).toBeNull(); // not an id: never asked

        (global as any).fetch = jest.fn(async () => {
            throw new Error("offline");
        });
        expect(await linkToShare("S1other", "the long one", false)).toBe("the long one");
        (global as any).fetch = jest.fn(async () => ({ ok: false }));
        expect(await shortenCode("S1third")).toBeNull();
        (global as any).fetch = jest.fn(async () => ({ ok: true, json: async () => ({ id: "<script>" }) }));
        expect(await shortenCode("S1fourth")).toBeNull();
    });

    it("reads a short link's id", () => {
        window.history.replaceState(null, "", "/?s=Ab3dE9xYz1&story=1");
        expect(shortIdFromUrl()).toBe("Ab3dE9xYz1");
        window.history.replaceState(null, "", "/?s=bad!");
        expect(shortIdFromUrl()).toBeNull();
        window.history.replaceState(null, "", "/");
    });
});
