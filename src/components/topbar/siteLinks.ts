// Everything else on spotlegame.co.uk, in the same four groups as the site's navigation bar. Full links, so they work
// wherever this copy of the game is hosted. The blurbs go through t() (see i18n/fr.ts).
export interface SiteLink {
    emoji: string;
    name: string;
    blurb: string;
    url: string;
}

const SITE = "https://spotlegame.co.uk";

export const GAMES: SiteLink[] = [
    { emoji: "🟩", name: "Spotle", blurb: "The incognito daily word puzzle", url: `${SITE}/` },
    { emoji: "6️⃣", name: "6potle", blurb: "Spotle with six-letter words", url: `${SITE}/six` },
    { emoji: "🗺️", name: "Hidabout", blurb: "Find the city hiding on the map", url: `${SITE}/hidabout/` },
    { emoji: "🔎", name: "Find Donald", blurb: "Spot Donald Trump in the White House crowd, against the clock", url: `${SITE}/finddonald/` },
];

export const SITE_GROUPS: { name: string; links: SiteLink[] }[] = [
    {
        name: "Cycling",
        links: [
            { emoji: "🔗", name: "FIT Merge", blurb: "Join FIT rides into one", url: `${SITE}/fitmerge/` },
            { emoji: "🧵", name: "GPX Merge", blurb: "Join GPX tracks into one", url: `${SITE}/gpxmerge/` },
            { emoji: "🩹", name: "FIT Repair", blurb: "Fix corrupt FIT files", url: `${SITE}/fitrepair/` },
            { emoji: "🧮", name: "Cycling Calculators", blurb: "FTP, zones and gears", url: `${SITE}/cyclingcalc/` },
            { emoji: "📈", name: "Power Curve & Fitness", blurb: "Best efforts, fitness and form", url: `${SITE}/powercurve/` },
            { emoji: "🏋️", name: "Workout Builder", blurb: "Zwift, ERG / MRC and Garmin workouts", url: `${SITE}/workoutbuilder/` },
            { emoji: "⏱️", name: "Race Pacer", blurb: "Power plan for a GPX route", url: `${SITE}/racepacer/` },
            { emoji: "🍌", name: "Ride Fuel Planner", blurb: "Carbs, fluid and sodium per hour", url: `${SITE}/fuelplanner/` },
        ],
    },
    {
        name: "Simulators",
        links: [
            { emoji: "✈️", name: "GPX to MSFS 2024", blurb: "Turn a route into scenery", url: `${SITE}/gpx2msfs/` },
            { emoji: "🚴", name: "Tacx Bike for MSFS 2024", blurb: "Ride your trainer in Flight Simulator", url: `${SITE}/tacxbike/` },
            { emoji: "🐎", name: "Tacx Bike for RDR2", blurb: "Ride your trainer in Red Dead 2", url: `${SITE}/rdr2bike/` },
            { emoji: "🧭", name: "RDR2 Route Planner", blurb: "Plan rides on the RDR2 map", url: `${SITE}/rdr2route/` },
        ],
    },
    { name: "Games", links: GAMES },
    {
        name: "More",
        links: [
            { emoji: "🔋", name: "EV Range Calculator", blurb: "Electric car range", url: `${SITE}/evrange/` },
            { emoji: "⛽", name: "EV vs Gas Car", blurb: "Should you trade in for an EV?", url: `${SITE}/evvsgas/` },
            { emoji: "📐", name: "DWFx to PDF", blurb: "Convert DWFx drawings to PDF", url: `${SITE}/dwfx2pdf/` },
            { emoji: "🏀", name: "Basketball Play Designer", blurb: "Draw and animate plays", url: `${SITE}/basketball-play-designer/` },
        ],
    },
];
