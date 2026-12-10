import { relayHttp } from "../analytics/analytics";

// Short links to a season: the relay keeps the season's code and hands back a short id (see server/relay.js), so a
// link reads …/houseguests/?s=Ab3dE9xYz1 instead of thousands of letters. When the relay can't be reached (or is
// slow), the long link still works: nothing depends on this.

const ID = /^[A-Za-z0-9_-]{6,16}$/;
const WAIT_MS = 2500;
const made = new Map<string, string>(); // code -> id, this page load

function withTimeout(ms: number): { signal?: AbortSignal; done: () => void } {
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), ms);
        return { signal: controller.signal, done: () => clearTimeout(timer) };
    } catch (e) {
        return { done: () => undefined };
    }
}

// The short id for a season's code, or null (no relay, too slow, refused).
export async function shortenCode(code: string): Promise<string | null> {
    if (made.has(code)) return made.get(code)!;
    if (typeof fetch !== "function") return null;
    const t = withTimeout(WAIT_MS);
    try {
        // text/plain: a "simple" request, so no extra round trip to ask permission first
        const res = await fetch(relayHttp() + "/s", { method: "POST", body: code, headers: { "Content-Type": "text/plain" }, signal: t.signal });
        if (!res.ok) return null;
        const id = (await res.json()).id;
        if (typeof id !== "string" || !ID.test(id)) return null;
        made.set(code, id);
        return id;
    } catch (e) {
        return null;
    } finally {
        t.done();
    }
}

// The season's code behind a short id, or null.
export async function codeForShortId(id: string): Promise<string | null> {
    if (!ID.test(id) || typeof fetch !== "function") return null;
    const t = withTimeout(8000);
    try {
        const res = await fetch(`${relayHttp()}/s/${id}`, { signal: t.signal });
        return res.ok ? (await res.text()).trim() : null;
    } catch (e) {
        return null;
    } finally {
        t.done();
    }
}

// A `?s=ID` link: its id.
export function shortIdFromUrl(): string | null {
    try {
        const id = new URLSearchParams(window.location.search).get("s");
        return id && ID.test(id) ? id : null;
    } catch (e) {
        return null;
    }
}

export function shortLink(id: string, story: boolean): string {
    const { origin, pathname } = window.location;
    return `${origin}${pathname}?s=${id}${story ? "&story=1" : ""}`;
}

// The link to share: short when the relay answers in time, the long one otherwise.
export async function linkToShare(code: string, longLink: string, story: boolean): Promise<string> {
    const id = await shortenCode(code);
    return id ? shortLink(id, story) : longLink;
}
