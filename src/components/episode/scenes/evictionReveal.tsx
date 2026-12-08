import React from "react";

// Live eviction, the way the host reads it: "The votes are in." Then the count, a pause that could be half a second
// or three (nobody knows how long), and the name. A tie goes to the Head of Household's sole vote first. The full
// results (who voted which way, the faces) only show once the host is done.

export interface RevealLine {
    text: string;
    // how long before the next line, in ms (the last line: how long before the results show)
    wait: number;
    big?: boolean; // the name: the line everyone's waiting for
}

// The host's lines for a straight vote: the count, a random pause, then the name.
export function verdictLines(count: string, evicted: string, pause: number): RevealLine[] {
    return [
        { text: "The votes are in.", wait: 1300 },
        { text: count, wait: pause },
        { text: `${evicted}, you have been evicted from the house.`, wait: 1200, big: true },
    ];
}

// A tie: the Head of Household casts the sole vote, after the same random pause.
export function tieLines(soleVote: string, vote: string, evicted: string, pause: number): RevealLine[] {
    return [
        { text: "The votes are in…", wait: 1300 },
        { text: "…and we have a tie.", wait: 1500 },
        { text: soleVote, wait: 2200 },
        { text: vote, wait: pause },
        { text: `${evicted}, you have been evicted from the house.`, wait: 1200, big: true },
    ];
}

// The pause before the name: anywhere from half a second to three.
export function suspense(rand: () => number = Math.random): number {
    return Math.round(500 + rand() * 2500);
}

function reducedMotion(): boolean {
    return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function EvictionReveal(props: { lines: RevealLine[]; children: React.ReactNode }) {
    const { lines } = props;
    const [shown, setShown] = React.useState(1);
    const done = shown > lines.length;
    React.useEffect(() => {
        if (done) return;
        const t = setTimeout(() => setShown((n) => n + 1), reducedMotion() ? 50 : lines[shown - 1].wait);
        return () => clearTimeout(t);
    }, [shown, done, lines]);
    return (
        <div className="bbb-evict-reveal">
            <div className="bbb-evict-host">
                <div className="bbb-evict-mic" aria-hidden="true">
                    🎙️
                </div>
                <div className="bbb-evict-bubbles" aria-live="polite">
                    {lines.slice(0, Math.min(shown, lines.length)).map((l, i) => (
                        <p key={i} className={`bbb-evict-line${l.big ? " is-big" : ""}`}>
                            {l.text}
                        </p>
                    ))}
                </div>
            </div>
            {done ? (
                props.children
            ) : (
                <button type="button" className="bbb-evict-skip" onClick={() => setShown(lines.length + 1)}>
                    ⏩ Skip
                </button>
            )}
        </div>
    );
}
