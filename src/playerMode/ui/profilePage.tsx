import React from "react";
import { cartoonFor } from "../../cartoon/cartoon";
import { t } from "../../i18n/i18n";
import { earlierFace, earlierName, Profile, profile$, saveProfile } from "../../prefs/profile";
import { mainContentStream$, pushToMainContentStream } from "../../subjects/subjects";
import { Screens } from "../../components/topbar/topBar";
import { inlineBlobImages } from "../save/serialize";
import { APP_NAME } from "../terms";
import { FaceEditor } from "./faceEditor";

// Who's playing on this device: their name and avatar. Opens the first time they start a game (see ensureProfile),
// and from the start screen whenever they want to change it.
export function ProfilePage(props: { firstTime?: boolean; onDone: (p: Profile) => void; onCancel: () => void }) {
    const existing = profile$.value;
    const startName = existing ? existing.name : earlierName();
    const startFace = existing ? existing.imageURL : earlierFace();
    const [error, setError] = React.useState<string | null>(null);
    const [saving, setSaving] = React.useState(false);
    return (
        <div className="bbb-profile-page">
            <div className="bbb-hero small">
                <div className="bbb-hero-kicker">{props.firstTime ? t("Welcome to {app}", { app: APP_NAME }) : t("Your profile")}</div>
                <h1>{props.firstTime ? t("Who's moving in?") : t("Your profile")}</h1>
                <p>
                    {t(
                        "Your name and face in the house. You'll play as them in your seasons, the daily season and online games. Change them here any time."
                    )}
                </p>
            </div>
            <FaceEditor
                title={t("👤 Your name and avatar")}
                original={{ name: "", imageURL: cartoonFor(startName || "You") }}
                current={{ name: startName, imageURL: startFace || cartoonFor(startName || "You") }}
                saveLabel={saving ? t("Saving…") : props.firstTime ? t("Save and play") : t("Save")}
                cancelLabel={props.firstTime ? t("Not now") : t("Cancel")}
                onSave={async (look) => {
                    const name = look.name.trim();
                    if (!name) return setError(t("Pick a name first."));
                    if (saving) return;
                    setSaving(true);
                    // a photo upload is a blob: link that dies with the page: keep a small copy instead
                    const face = { imageURL: look.imageURL };
                    await inlineBlobImages([face], 128);
                    const profile = { name, imageURL: face.imageURL.startsWith("blob:") ? cartoonFor(name) : face.imageURL };
                    saveProfile(profile);
                    props.onDone(profile);
                }}
                onCancel={props.onCancel}
            />
            {error && <p className="bbb-profile-error">{error}</p>}
        </div>
    );
}

// Before a game they play in: the profile page first, if they've never set one. `then` runs once it's saved (or
// straight away if it already was); "Not now" goes back to the screen they came from.
export function ensureProfile(then: (p: Profile) => void) {
    const p = profile$.value;
    if (p) return then(p);
    const back = mainContentStream$.value;
    pushToMainContentStream(<ProfilePage firstTime onDone={then} onCancel={() => pushToMainContentStream(back, Screens.Ingame)} />, Screens.Ingame);
}

// The profile page from the start screen: back to where they were when it's saved.
export function showProfilePage() {
    const back = mainContentStream$.value;
    const home = () => pushToMainContentStream(back, Screens.Ingame);
    pushToMainContentStream(<ProfilePage onDone={home} onCancel={home} />, Screens.Ingame);
}

// A small badge for the start screen: your face and name, or an invitation to set them.
export function ProfileBadge() {
    const [p, setP] = React.useState(profile$.value);
    React.useEffect(() => {
        const sub = profile$.subscribe(setP);
        return () => sub.unsubscribe();
    }, []);
    return (
        <button type="button" className="button is-light bbb-profile-badge" onClick={showProfilePage}>
            {p ? (
                <>
                    <img src={p.imageURL || cartoonFor(p.name)} alt="" />
                    <span>{p.name}</span>
                </>
            ) : (
                <span>👤 {t("Set up your profile")}</span>
            )}
        </button>
    );
}
