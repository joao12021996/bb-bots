import React from "react";
import { loadMyGender, loadMyInterests, saveMyGender, saveMyInterests } from "../../career/myInterests";
import { Gender, GENDERS } from "../../model/playerProfile";
import { canAdd, dealInterests, DISLIKES_EACH, INTERESTS, Interests, LIKES_EACH } from "../social/interests";

// Your likes and dislikes: tap once to love it, twice to hate it, again to clear. Things that would contradict
// what you've picked (hate the outdoors, after loving hiking) can't be picked. Kept on this device.
export function InterestsPicker() {
    const [open, setOpen] = React.useState(false);
    const [mine, setMine] = React.useState<Interests>(() => loadMyInterests() || { likes: [], dislikes: [] });
    const [gender, setGender] = React.useState<Gender | null>(() => loadMyGender());
    const pickGender = (g: Gender) => {
        const next = gender === g ? null : g;
        setGender(next);
        saveMyGender(next);
    };
    const update = (next: Interests) => {
        setMine(next);
        saveMyInterests(next);
    };
    const tap = (id: string) => {
        if (mine.likes.includes(id)) {
            const without = { likes: mine.likes.filter((x) => x !== id), dislikes: mine.dislikes };
            update(mine.dislikes.length < DISLIKES_EACH && canAdd(without, id, "dislike") ? { ...without, dislikes: [...without.dislikes, id] } : without);
        } else if (mine.dislikes.includes(id)) update({ likes: mine.likes, dislikes: mine.dislikes.filter((x) => x !== id) });
        else if (mine.likes.length < LIKES_EACH && canAdd(mine, id, "like")) update({ ...mine, likes: [...mine.likes, id] });
        else if (mine.dislikes.length < DISLIKES_EACH && canAdd(mine, id, "dislike")) update({ ...mine, dislikes: [...mine.dislikes, id] });
    };
    const summary =
        mine.likes.length === 0
            ? "Not set: you'll get some at random."
            : `💚 ${mine.likes.length}/${LIKES_EACH} · 💔 ${mine.dislikes.length}/${DISLIKES_EACH}`;
    return (
        <div className="bbb-card-box bbb-interests-picker">
            <div className="bbb-card-title">
                💬 Your likes and dislikes{" "}
                <button type="button" className="button is-small is-light" onClick={() => setOpen(!open)}>
                    {open ? "Done" : "Edit"}
                </button>
            </div>
            <p className="bbb-subtle">
                {summary} Houseguests who share them warm to you; you can bring them up when you talk.
            </p>
            <p className="bbb-subtle">
                Your gender:{" "}
                {GENDERS.map((g) => (
                    <button
                        key={g.id}
                        type="button"
                        className={`button is-small ${gender === g.id ? "is-info" : "is-light"}`}
                        aria-pressed={gender === g.id}
                        onClick={() => pickGender(g.id)}
                    >
                        {g.emoji} {g.label}
                    </button>
                ))}{" "}
                {gender ? "Houseguests of the same gender get on a little better with you." : "Not set."}
            </p>
            {open && (
                <>
                    <p className="bbb-subtle">
                        Tap once: 💚 love it. Twice: 💔 can't stand it. Again: neither. Up to {LIKES_EACH} of each.
                    </p>
                    <div className="bbb-interest-chips">
                        {INTERESTS.map((i) => {
                            const liked = mine.likes.includes(i.id);
                            const hated = mine.dislikes.includes(i.id);
                            const free = liked || hated || (mine.likes.length < LIKES_EACH && canAdd(mine, i.id, "like")) || (mine.dislikes.length < DISLIKES_EACH && canAdd(mine, i.id, "dislike"));
                            return (
                                <button
                                    key={i.id}
                                    type="button"
                                    className={`button is-small ${liked ? "is-success" : hated ? "is-danger" : "is-light"}`}
                                    disabled={!free}
                                    onClick={() => tap(i.id)}
                                >
                                    {liked ? "💚 " : hated ? "💔 " : ""}
                                    {i.name}
                                </button>
                            );
                        })}
                    </div>
                    <p>
                        <button type="button" className="button is-small is-info" onClick={() => update(dealInterests(`${Date.now()}:${Math.random()}`))}>
                            🎲 Random
                        </button>{" "}
                        <button type="button" className="button is-small is-light" onClick={() => update({ likes: [], dislikes: [] })}>
                            Clear
                        </button>
                    </p>
                </>
            )}
        </div>
    );
}
