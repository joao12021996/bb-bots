import { hash01, PersonalityId } from "./personality";
import { PitchReason } from "./pitch";

// Talking to bots in your own words. There's no AI here: a message is matched against what houseguests
// usually talk about (targets, votes, deals, small talk), the game decides how the bot reacts (the same
// rules as the social buttons), and the bot answers in its own voice. Free and offline, and it gives the
// same answer on every device, so it works online too.

export const TALK_MAX_LENGTH = 140; // short and to the point, like a tweet
export const TALKS_PER_BLOCK = 12; // the most messages a houseguest will take in one social block
export const TALKS_MIN = 2; // ...and the fewest: everyone gives you a couple of minutes

// How many messages a houseguest has time for this block, from how they feel about you (-1 to 1), how chatty
// they are (their personality's `chats`, 1 = usual) and a roll (0 to 1) for their mood. Mood counts a little
// more than how they feel, so friends usually want to talk and enemies usually don't, but not always: a friend
// can be busy, and someone who can't stand you might want to hear you out.
export function talkPatience(relationship: number, chats: number, roll: number): number {
    const liking = (Math.max(-1, Math.min(1, relationship)) + 1) / 2;
    const want = Math.max(0, Math.min(1, (0.45 * liking + 0.55 * roll) * (0.8 + 0.2 * chats)));
    return TALKS_MIN + Math.round(want * (TALKS_PER_BLOCK - TALKS_MIN));
}

export type TalkIntent =
    | { kind: "askTarget" }
    | { kind: "askVote" }
    | { kind: "askFeeling" }
    | { kind: "askPower" }
    | { kind: "askOpinion"; aboutId: number }
    | { kind: "askAllies" }
    | { kind: "final2" }
    | { kind: "alliance"; name?: string }
    | { kind: "pitch"; targetId: number; reason?: PitchReason }
    | { kind: "tellVote"; targetId: number }
    | { kind: "tellTarget"; targetId: number }
    | { kind: "rumour"; targetId: number; rumour: "coming" | "secretAlliance" | "trashTalk" }
    | { kind: "keepMe"; pity: boolean }
    | { kind: "flirt" }
    | { kind: "insult" }
    | { kind: "compliment" }
    | { kind: "thanks" }
    | { kind: "apology" }
    | { kind: "bye" }
    | { kind: "howAreYou" }
    | { kind: "greet" }
    | { kind: "small"; topic?: "comps" | "home" | "food" | "game" }
    | { kind: "unknown"; question: boolean };

export interface TalkLine {
    who: "me" | "bot" | "note"; // you, the houseguest, or what happened (a deal, a pitch...)
    text: string;
    day: number;
}

function escape(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalize(text: string): string {
    return text
        .toLowerCase()
        .replace(/[‘’`]/g, "'")
        .replace(/\s+/g, " ")
        .trim();
}

// Which of these houseguests the message names, by full or first name, in the order they're mentioned.
export function mentionsIn(text: string, people: { id: number; name: string }[]): number[] {
    const t = normalize(text);
    const found: { id: number; at: number }[] = [];
    people.forEach((p) => {
        const full = p.name.toLowerCase().trim();
        const first = full.split(/\s+/)[0];
        const options = [full, ...(first.length >= 3 && first !== full ? [first] : [])];
        let at = -1;
        options.forEach((o) => {
            const m = new RegExp(`(^|[^a-z0-9])${escape(o)}($|[^a-z0-9])`).exec(t);
            if (m && (at < 0 || m.index < at)) at = m.index;
        });
        if (at >= 0) found.push({ id: p.id, at });
    });
    return found.sort((a, b) => a.at - b.at).map((f) => f.id);
}

function reasonOf(t: string): PitchReason | undefined {
    if (/coming for (you|u)\b|after (you|u)\b|targeting (you|u)\b|wants (you|u) (out|gone)|talking (about|crap about|trash about) (you|u)\b|your name|hates (you|u)\b|throw (you|u)/.test(t))
        return "relationship";
    if (/for me\b|coming for me|after me\b|targeting me|wants me (out|gone)|do (it|this) for me|favou?r|hates me/.test(t)) return "personal";
    if (/\bcomps?\b|competition|wins?\b|winning|beast|strong|athletic|veto|\bpov\b|\bhoh\b|physical/.test(t)) return "comps";
    if (/social|everyone likes|playing (everyone|everybody|the house)|liked|charm|floater|manipulat|fake|two.?faced|snake|running the house/.test(t)) return "social";
    return undefined;
}

// What the message is about. `aboutIds`: other houseguests it names (not you, not the bot you're talking to).
export function readMessage(text: string, aboutIds: number[], ctx: { iAmHoh: boolean }): TalkIntent {
    const t = normalize(text);
    const question = /\?\s*$/.test(t) || /^(who|what|why|how|are|do|does|did|will|would|can|could|is|should|have|which|where)\b/.test(t);
    const about = aboutIds[0];

    if (/\bwho\b.*\b(alliance|allian|working with|close to|closest|aligned|team|loyal to|tight with|trust)\b/.test(t) || /\b(your|ur) (alliance|allies|people|crew)\b/.test(t))
        return { kind: "askAllies" };
    if (/final (two|2)\b|\bf2\b|final duo|to the end together|end (this|it) together|ride or die/.test(t)) return { kind: "final2" };
    if (/\balliance\b|team up|work together|\balign\b|work with me|be a team|partners?\b|each other'?s backs?/.test(t) && about === undefined) {
        const quoted = /["“]([^"”]{1,30})["”]/.exec(text);
        return { kind: "alliance", name: quoted ? quoted[1].trim() : undefined };
    }

    if (about !== undefined) {
        if (/\b(i'?m|i am|i'?ll|i will|gonna|going to|planning to|plan to)\b.{0,12}\bvot/.test(t) || /\bmy vote\b/.test(t)) return { kind: "tellVote", targetId: about };
        if (ctx.iAmHoh && /\b(i'?m|i am|i'?ll|i will|gonna|going to|my)\b.{0,12}\b(nominat|put(ting)? up|target|backdoor|renom)/.test(t))
            return { kind: "tellTarget", targetId: about };
        // a rumour: something about them, told to the bot, with nothing asked of it (asking is a pitch)
        const ask = /evict|get .{0,20}\bout\b|backdoor|nominat|put .{0,15}\bup\b|go(ing)? after|vote .{0,20}\bout\b|send .{0,20}\bhome|(has|have|needs?|got|gotta) to go|gotta go|get rid of|take .{0,10}\bout\b|we should|let'?s|you should/;
        if (!question && !ask.test(t)) {
            if (/secret alliance|(has|have|got|in|formed|made|started) an? (secret |little |side )?alliance|(alliance|deal) (behind|without) (your|ur) back/.test(t))
                return { kind: "rumour", targetId: about, rumour: "secretAlliance" };
            if (/(talk(s|ed|ing)?|said|saying|says) (trash|crap|smack|shit|bad|badly|stuff|things)\b|trash.?talk|bad.?mouth|making fun of (you|u)|behind (your|ur) back|(said|saying|says) .{0,25}about (you|u)\b/.test(t))
                return { kind: "rumour", targetId: about, rumour: "trashTalk" };
            if (/coming (for|after) (you|u)\b|(after|targeting|gunning for) (you|u)\b|wants (you|u) (out|gone)|put(ting)? (you|u) up|nominat\w* (you|u)\b|(your|ur) name/.test(t))
                return { kind: "rumour", targetId: about, rumour: "coming" };
        }
        if (
            /evict|get .{0,20}\bout\b|\btarget|backdoor|nominat|put .{0,15}\bup\b|go(ing)? after|vote .{0,20}\bout\b|send .{0,20}\bhome|threat|(has|have|needs?|got|gotta) to go|gotta go|coming for|after (you|me|us)|dangerous|cut .{0,10}\bloose|get rid of|take .{0,10}\bout\b|can'?t (be )?trust|snake|liar|playing (you|everyone)/.test(
                t
            )
        )
            return { kind: "pitch", targetId: about, reason: reasonOf(t) };
        return { kind: "askOpinion", aboutId: about };
    }

    if (
        /\b(secret )?powers?\b|advantage|hidden immunity|overthrow|ghost swap|extra vote|nullifier/.test(t) &&
        /\b(you|u|your|ur)\b/.test(t) &&
        !/\bpower of veto\b|\bveto\b/.test(t)
    )
        return { kind: "askPower" };
    if (/\bvot(e|es|ing)\b/.test(t) && /\b(who|which|how|what)\b/.test(t) && !/\b(me|my)\b.*\bvote/.test(t)) return { kind: "askVote" };
    if (
        /\bwho\b.{0,30}\b(target|nominat|put(ting)? up|going after|gunning|want (out|gone|evicted)|backdoor|after|coming for|send home|go home|leave|evict)/.test(t) ||
        /\b(your|ur) (target|plan|nominations?|noms)\b/.test(t)
    )
        return { kind: "askTarget" };
    if (/keep me|vote (for me|to keep me|me to stay)|save me|let me stay|need (your|ur) vote|vote with me|keep me here|don'?t vote me/.test(t))
        return { kind: "keepMe", pity: /please|beg|family|deserve|need this|for my|dream|kids|mom|dad/.test(t) };
    if (
        /are we (good|cool|ok|okay|solid|tight)|we good|we cool|do you (trust|like) me|can i trust (you|u)|(mad|angry|upset) (at|with) me|how do you feel about me|where do (we|i) stand|are you with me|(got|have) my back|still friends|we still|what do you think of me|you like me/.test(
            t
        )
    )
        return { kind: "askFeeling" };
    if (/\b(cute|hot|crush|date|kiss|gorgeous|beautiful|handsome|cuddle|showmance|attractive|flirt|sexy|babe|pretty)\b/.test(t)) return { kind: "flirt" };
    if (/hate (you|u)|idiot|stupid|liar|snake|annoying|loser|shut up|\bfake\b|trash|dumb|ugly|clown|f+u+c+k|screw (you|u)|\bweak\b|pathetic|rat\b|useless/.test(t))
        return { kind: "insult" };
    if (/sorry|apolog|my bad|forgive/.test(t)) return { kind: "apology" };
    if (/thank|thx|\bty\b|appreciate/.test(t)) return { kind: "thanks" };
    if (
        /love (you|u)|(you'?re|you are|ur|u r) (great|awesome|amazing|the best|cool|funny|smart|sweet|nice|kind|a legend|my favou?rite)|great job|nice job|well played|good job|proud of (you|u)|you rock|like you\b|good game|congrat/.test(
            t
        )
    )
        return { kind: "compliment" };
    if (/^(bye|see (you|ya|u)|later|gtg|got to go|gotta go|good ?night|night|cya|catch you)\b/.test(t)) return { kind: "bye" };
    if (/how are (you|u)|how'?s it going|how (you|u) doing|how are things|(you|u) (ok|okay|alright)\b|what'?s up|\bsup\b|wyd|how'?s (your|ur) day|how (do|are) (you|u) feel/.test(t))
        return { kind: "howAreYou" };
    if (/^(hi+|hey+|hello|yo|hiya|howdy|good (morning|afternoon|evening)|morning|heya|oi)\b/.test(t)) return { kind: "greet" };
    if (/\bcomps?\b|competition|\bhoh\b|\bveto\b|\bpov\b|challenge|win(ning)?\b/.test(t)) return { kind: "small", topic: "comps" };
    if (/\bhome\b|family|miss|outside|back home|kids|dog|cat|job|work\b/.test(t)) return { kind: "small", topic: "home" };
    if (/food|eat|slop|cook|dinner|lunch|breakfast|hungry|snack/.test(t)) return { kind: "small", topic: "food" };
    if (/\bgame\b|strategy|move|week|block|eviction|house|jury/.test(t)) return { kind: "small", topic: "game" };
    return { kind: "unknown", question };
}

// ---------- the bot's side ----------

export type Reply =
    | "greet"
    | "howFine"
    | "howNominee"
    | "howHoh"
    | "howHaveNot"
    | "small"
    | "smallComps"
    | "smallHome"
    | "smallFood"
    | "smallGame"
    | "compliment"
    | "insult"
    | "thanks"
    | "apology"
    | "bye"
    | "dodge"
    | "listen"
    | "busy"
    | "tired"
    | "targetIs"
    | "targetHoh"
    | "targetSecret"
    | "targetNoone"
    | "voteNoNoms"
    | "voteNominee"
    | "voteHoh"
    | "voteNotYet"
    | "feelClose"
    | "feelFriendly"
    | "feelNeutral"
    | "feelWary"
    | "feelEnemy"
    | "feelBonded"
    | "feelBondedWary"
    | "powerYes"
    | "powerNo"
    | "powerCoy"
    | "opLove"
    | "opLike"
    | "opMeh"
    | "opDislike"
    | "opHate"
    | "alliesYours"
    | "alliesClose"
    | "alliesSecret"
    | "accept"
    | "decline"
    | "pitchYes"
    | "pitchNo"
    | "heard"
    | "alreadyF2"
    | "alreadyAllied"
    | "notNow"
    | "flirtYes"
    | "flirtNo"
    | "chatYes"
    | "chatNo"
    | "rumourYes"
    | "rumourNo"
    | "confrontYes"
    | "confrontNo"
    | "meetingYes"
    | "meetingNo"
    | "pityYes"
    | "flirtAwkward"
    | "flirtCreepy"
    | "vetoYes"
    | "vetoNo";

const GENERIC: { [r in Reply]: string[] } = {
    greet: ["Hey! What's up?", "Oh hey, you.", "Hi! Sit, sit."],
    howFine: ["I'm good, just trying to survive another week.", "Can't complain. Well, I can, but I won't.", "Honestly? Doing alright."],
    howNominee: ["I'm on the block. How do you think I'm doing?", "Stressed. Very, very stressed.", "Packing my bag just in case. Not great."],
    howHoh: ["Living in the HoH room, eating the HoH snacks. Pretty good!", "Great, but everybody wants something from me this week."],
    howHaveNot: ["I've eaten nothing but slop for days. Ask me later.", "Cold showers and slop. Living the dream."],
    small: ["Ha, yeah.", "For real.", "Tell me about it.", "I hear you."],
    smallComps: ["The next comp is going to be brutal, I can feel it.", "I need a win soon. Badly.", "Comps are half luck in here, honestly."],
    smallHome: ["I miss home so much. My own bed. Silence.", "Don't make me think about home, I'll cry."],
    smallFood: ["If I see one more bowl of slop...", "Somebody ate my leftovers again, and I have suspects."],
    smallGame: ["This week is crazy. Nobody knows anything.", "The house is so weird right now.", "Everyone's scrambling."],
    compliment: ["Aw, stop. Okay, keep going.", "You're sweet. I like you too.", "Ha, thank you!"],
    insult: ["Wow. Okay.", "Noted. I'll remember that.", "Cool, cool. Good talk."],
    thanks: ["Anytime.", "Of course!", "Don't mention it."],
    apology: ["It's fine. We're fine.", "Okay. Apology accepted. Mostly.", "Thanks for saying that."],
    bye: ["See you around.", "Later!", "Go, go. People are watching anyway."],
    dodge: ["Ha. Nice try.", "I'm not getting into that right now.", "Hmm. Ask me again later."],
    listen: ["Okay...", "Mm-hm.", "Interesting.", "Right."],
    busy: ["Let's talk about that later. People are watching.", "Not now. Find me next time, when it's quiet."],
    tired: ["I have to go, the Diary Room is calling me.", "Okay, I need a nap. Talk later!", "We've been talking forever, people are going to notice."],
    targetIs: ["Honestly? {name}.", "Between us: {name}.", "{name}. Keep that to yourself."],
    targetHoh: ["My target? {name}. That's why they're up there.", "{name}. That's the plan, and I'm sticking to it."],
    targetSecret: ["I'm keeping that to myself for now.", "Why do you want to know?", "Nobody, yet. I'm just watching."],
    targetNoone: ["Nobody. I'm just trying to get along with everybody.", "No one, really. I'm floating this week."],
    voteNoNoms: ["Nobody's even on the block yet.", "Ask me once there are nominations."],
    voteNominee: ["I'm on the block. I don't get a vote. I need yours, though.", "Nominees don't vote. I'm a little busy trying to stay."],
    voteHoh: ["I'm HoH, I only vote if there's a tie.", "HoH breaks ties. Hopefully it doesn't come to that."],
    voteNotYet: ["I haven't decided yet. Ask me closer to the vote.", "Still thinking. Ask me on eviction day."],
    feelClose: ["Of course! You're one of my people.", "Are you kidding? I'd ride for you.", "We're solid. Always."],
    feelFriendly: ["Yeah, we're good!", "I like you. We're good.", "We're cool."],
    feelNeutral: ["We're fine, I guess? We don't talk that much.", "I don't know you that well yet, honestly.", "We're okay."],
    feelWary: ["Honestly? I'm not sure about you.", "I've heard some things. We'll see.", "I don't know if I trust you yet."],
    feelEnemy: ["You know exactly where we stand.", "Don't pretend we're friends.", "No. We're not good."],
    feelBonded: ["We've got a deal, don't we? I'm sticking to it.", "We're in this together. That hasn't changed.", "Yeah. We made a deal, and it stands."],
    feelBondedWary: ["We have a deal. I'm holding you to it.", "We're in a deal, so... we're good. Right?", "As long as our deal still stands, we're fine."],
    powerYes: ["Between us? Yes. {name}. Don't tell a soul.", "Okay... yes. {name}. You're the only one who knows.", "I trust you, so yes: {name}."],
    powerNo: ["No. I wish I did.", "Nope. Nothing. Do you?", "Me? No. I'd have used it by now."],
    powerCoy: ["Wouldn't you like to know?", "Ha. If I did, would I tell you?", "Let's just say I'm not worried."],
    opLove: ["{name}? I love them. Don't come for {name}.", "{name} is my person in here."],
    opLike: ["{name}'s cool. I like them.", "I get along with {name}."],
    opMeh: ["{name}? I don't really know them.", "No strong feelings about {name}.", "{name} is... fine?"],
    opDislike: ["{name}? Not a fan.", "I don't trust {name} as far as I can throw them.", "{name} gets on my nerves."],
    opHate: ["Don't even say that name to me.", "{name}? I can't stand them.", "I'd send {name} home tomorrow."],
    alliesYours: ["You know who: {name}. That's my priority.", "We've got {name}. That's my people."],
    alliesClose: ["Between us? {name}. Don't repeat that.", "I'm close with {name}. That's all you get."],
    alliesSecret: ["I'm playing my own game.", "Nobody. Me, myself and I.", "Why, who are YOU working with?"],
    accept: ["Deal.", "You know what? Yes.", "Okay. I'm in."],
    decline: ["I don't know about that...", "Not yet. Let's see how the week goes.", "I can't promise that right now."],
    pitchYes: ["You're right. {name} has to go.", "You know what, I've been thinking the same about {name}.", "Okay. {name}. I hear you."],
    pitchNo: ["I don't know about {name}...", "{name}? I don't see it.", "Hmm. Not sure I buy that."],
    heard: ["Good to know.", "Okay, noted.", "Thanks for telling me."],
    alreadyF2: ["We already have a final two, remember?", "We're already locked in. You and me."],
    alreadyAllied: ["We're already together in {name}!", "We've already got {name}, silly."],
    notNow: ["That's not really a thing right now.", "Huh? Not this week."],
    flirtYes: ["Oh? Well... maybe.", "Stop it. Okay, don't stop.", "You're kind of cute too."],
    flirtNo: ["Ha. Let's just be friends.", "I'm here to play the game, sorry.", "Uh... no."],
    chatYes: ["Ha! I needed this. Thanks for hanging out.", "This was nice. We should do this more.", "Okay, you're actually fun."],
    chatNo: ["Mm-hm. Anyway...", "Sorry, I'm a bit distracted.", "Yeah. Cool."],
    rumourYes: ["Wait, seriously? {name}?", "I knew something was off about {name}.", "{name}? Okay. Good to know."],
    rumourNo: ["Hm. That doesn't sound like {name}.", "Where did you hear that?", "I'll believe it when I see it."],
    confrontYes: ["Okay, okay. Maybe I had that coming.", "Fine. I hear you.", "Alright. Point taken."],
    confrontNo: ["Oh, you want to do this? Let's do this.", "Excuse me? Who do you think you are?", "Wow. You picked the wrong person."],
    meetingYes: ["...Okay. Everyone heard that.", "I don't even know what to say to that."],
    meetingNo: ["Really? In front of everyone?", "That was a mistake, and the house saw it."],
    vetoYes: ["Okay. You've convinced me.", "Alright. I hear you, and I'll do it.", "You make a good case. Fine."],
    vetoNo: ["I have to do what's best for my game.", "I can't promise you anything. Sorry.", "I'm still thinking it over."],
    flirtAwkward: ["Oh. Um. Wow.", "...I'm going to pretend that didn't happen.", "Ha... no. That was weird."],
    flirtCreepy: ["Okay, you need to stop. Seriously.", "Again? That's honestly creepy.", "I'm going to go now. Please don't follow me."],
    pityYes: ["Aw... okay. I'll think about keeping you.", "I hear you. I really do."],
};

// How each personality says it differently (anything missing: the usual way).
const VOICES: { [p in PersonalityId]: Partial<{ [r in Reply]: string[] }> } = {
    mastermind: {
        greet: ["Ah, just who I wanted to see.", "Perfect timing. Sit down."],
        small: ["Interesting. Go on.", "Mm. Everything means something in here."],
        compliment: ["Flattery. I respect it.", "Thank you. I'll remember you said that."],
        insult: ["Interesting choice. I'll remember it.", "Careful. I'm the wrong person to make an enemy of."],
        dodge: ["Everything in time.", "You'll find out when it matters.", "Let's talk about you instead."],
        targetSecret: ["My target? Whoever the house wants gone. I just help it along.", "I don't have targets. I have options."],
        alliesSecret: ["I'm close with everyone. That's the point.", "Officially? Nobody."],
        decline: ["Let me think a few moves ahead on that.", "Not yet. Timing matters."],
        accept: ["Smart. We'll do it quietly.", "Deal. Nobody needs to know."],
    },
    compBeast: {
        greet: ["Yo! You training today?", "What's up! Did you see that last comp?"],
        small: ["Yeah, yeah. Anyway, next comp's mine.", "Ha. Wanna do push-ups?"],
        compliment: ["Thanks! I've been working hard.", "Appreciate it. Gotta keep winning."],
        insult: ["Say that after I beat you in the next comp.", "Whatever. Scoreboard."],
        targetSecret: ["Whoever wins too much. Except me.", "I'll tell you when I win HoH."],
        targetNoone: ["Whoever beats me in a comp, I guess."],
        dodge: ["I don't overthink this stuff.", "Ask me after the comp."],
    },
    floater: {
        greet: ["Heyyy! I love talking to you.", "Hi hi hi!"],
        small: ["Totally!", "Omg, same.", "Haha, yes!"],
        compliment: ["Omg, you're so sweet! You're amazing too!", "Stop! I love you!"],
        insult: ["Whoa, okay... I'm just trying to get along with everyone.", "Rude! But okay."],
        targetSecret: ["Whoever the house wants, honestly.", "I'm going with the flow!"],
        targetNoone: ["Nobody! I love everybody in here.", "Me? Target someone? Never."],
        alliesSecret: ["I'm friends with everyone!", "I don't really do alliances. Everyone's my friend!"],
        dodge: ["Hmm, I'm not sure! Whatever everyone else thinks?"],
        accept: ["Yes! Love that!", "Okay yay, deal!"],
    },
    loyalSoldier: {
        greet: ["Hey, friend. How are you holding up?", "There you are."],
        compliment: ["That means a lot. I've got your back too.", "Thank you. I mean it."],
        insult: ["I didn't deserve that.", "Okay. I'll remember who said that."],
        targetSecret: ["I'll tell my people, when I'm sure they're my people.", "I don't share that with just anyone."],
        dodge: ["I'd rather not say. I don't lie, so I'm just not saying."],
        accept: ["You have my word.", "Deal. And I keep my deals."],
        decline: ["I don't make promises I can't keep. Not yet."],
        heard: ["Thank you for being honest with me."],
    },
    villain: {
        greet: ["What do you want?", "Oh. It's you."],
        small: ["Uh-huh.", "Fascinating. Truly.", "And?"],
        compliment: ["I know.", "Took you long enough to notice."],
        insult: ["Wow, did you think of that one all by yourself?", "Cute. You're going on my list.", "Say that to my face on eviction night."],
        thanks: ["Whatever.", "Yeah, yeah."],
        apology: ["You should be sorry.", "Fine. Don't do it again."],
        targetSecret: ["Wouldn't you like to know.", "Keep talking and it might be you."],
        targetIs: ["{name}. And I'll tell them myself.", "{name}, obviously. Can't stand them."],
        dodge: ["None of your business.", "Next question."],
        feelFriendly: ["You're one of the few people in here I can stand.", "You're fine. Don't let it go to your head."],
        feelNeutral: ["You're tolerable.", "Haven't decided about you yet."],
        decline: ["Not a chance.", "Ha. No."],
        accept: ["Fine. Don't make me regret it.", "Deal. Cross me and you'll regret it."],
    },
    superfan: {
        greet: ["Hey! This is such a big week, right?", "Oh good, I needed to talk game!"],
        small: ["This is going to make such good TV.", "The fans are going to love this.", "Classic. Absolutely classic."],
        smallGame: ["This is the most important week of the season. I can feel it.", "This week is going to be iconic."],
        compliment: ["Stop, that's going in my season highlights.", "Thank you! You're playing great too."],
        insult: ["Villain edit, huh? Bold.", "Wow. The fans won't like that."],
        targetSecret: ["You never reveal your target this early. Rule one.", "Ha! Every superfan knows not to answer that."],
        dodge: ["That's a question for the Diary Room."],
        accept: ["This is how legends are made. Deal!", "Iconic. I'm in."],
    },
    wildcard: {
        greet: ["Oh! Hi! I was just thinking about you. Or someone. Hi!", "Hey! Wanna hear a crazy idea?"],
        small: ["Wild.", "Do you ever think about how weird this house is?", "Totally. Wait, what were we talking about?"],
        compliment: ["Aww! You're my favourite today.", "Ha! Thanks! Want half my sandwich?"],
        insult: ["Okay, that's going in my villain origin story.", "Ouch. Noted. Maybe."],
        targetSecret: ["I'll decide when I wake up that day.", "My target? Chaos."],
        dodge: ["Ask me tomorrow, I might have a different answer.", "Who knows! Not me!"],
        accept: ["Sure, why not! Probably!", "Yes! Wait. Yes."],
        decline: ["Hmm, my gut says no. My gut changes a lot, though."],
    },
    charmer: {
        greet: ["Well, hello there.", "There's my favourite person."],
        small: ["You're so easy to talk to.", "Mm, tell me more."],
        compliment: ["Stop, you're making me blush. Don't stop.", "Takes one to know one."],
        insult: ["Ouch. You're cute when you're mean, though.", "Wow. And here I thought we had something."],
        targetSecret: ["I'd never tell. Not even you. Okay, maybe you, later.", "Let's not ruin a nice moment."],
        alliesSecret: ["I get along with everyone. Some more than others.", "Wouldn't you like to know."],
        dodge: ["Let's talk about something more fun. Like you.", "Why so serious?"],
        accept: ["For you? Of course.", "Deal. Seal it with a hug?"],
    },
    paranoid: {
        greet: ["Oh. Hi. Were you just talking to someone about me?", "Hey. Close the door."],
        small: ["Right. Sure. Why do you ask?", "Hm. Interesting that you'd say that."],
        compliment: ["Thanks... why? What do you want?", "That's nice. Suspiciously nice."],
        insult: ["I knew it. I knew you were against me.", "There it is. I've been waiting for that."],
        targetSecret: ["Whoever's coming after me. Which could be anyone.", "Why? Did someone say something?"],
        dodge: ["Why do you want to know?", "I'm not saying anything until I know who's listening."],
        accept: ["Okay. But if you cross me, I'll know.", "Deal. Don't make me regret trusting you."],
        decline: ["I can't. I don't know who to trust yet."],
    },
    sweetheart: {
        greet: ["Hi! I was hoping I'd see you.", "Hey you! How are you feeling?"],
        small: ["Aww, I love that.", "That's so nice.", "You're the best."],
        compliment: ["Oh my gosh, thank you! You're so lovely.", "That made my whole day."],
        insult: ["Oh. Okay. That really hurt.", "I'm sorry you feel that way."],
        thanks: ["Of course! Anytime.", "Aww, it's nothing!"],
        targetSecret: ["Honestly, I hate thinking about it.", "I don't want anyone to go home."],
        targetNoone: ["Nobody! I wish we could all stay.", "I really don't have one."],
        dodge: ["I'd rather not say. I don't want to hurt anyone."],
        accept: ["Yes! I'd love that.", "Of course. I promise."],
    },
    clown: {
        greet: ["Ladies and gentlemen, it's you!", "Ah, my favourite audience."],
        small: ["Ha! Good one.", "I'm stealing that for my act.", "You should be on TV. Oh wait."],
        compliment: ["Thank you, thank you, I'm here all week. Hopefully.", "Finally, someone recognizes my talent."],
        insult: ["Heckler! We've got a heckler!", "Ooh, roasted. I'll allow it."],
        targetSecret: ["My target? Whoever doesn't laugh at my jokes.", "That's classified. And also I forgot."],
        dodge: ["Knock knock. Who's there? Not my answer.", "Next question! Preferably a funny one."],
        accept: ["Deal! No take-backs.", "You've got yourself a partner in crime."],
    },
    rookie: {
        greet: ["Oh! Hi! Am I allowed to just talk to you?", "Hi! Sorry, I'm still figuring out how this works."],
        small: ["Really? I had no idea.", "Wow. Is it always like this in here?"],
        compliment: ["Really? Nobody's said that to me in here. Thank you!", "Oh! Thanks. That honestly made my day."],
        insult: ["Oh. That... really hurt, actually.", "Why would you say that? I thought we were okay."],
        targetSecret: ["Am I supposed to have one already?", "I don't know how you all pick. It feels awful."],
        targetNoone: ["Nobody! Is that bad? Should I have one?"],
        alliesSecret: ["I think I have friends in here? I hope I do.", "I like a lot of people. I don't know if that counts."],
        dodge: ["I don't think I'm supposed to say. Am I?", "Um. Can I get back to you on that?"],
        accept: ["Yes! Okay! What do I do now?", "Really? Yes. I won't let you down."],
        decline: ["I don't think I should. Sorry. Is that okay?"],
    },
    gossip: {
        greet: ["There you are. Sit, sit. I have news.", "Oh good, it's you. You will not believe this."],
        small: ["Mm-hm. And who told you that?", "Interesting. You know who else said that?"],
        compliment: ["Aw, thank you! Wait till I tell people you said that.", "You're sweet. Unlike some people in here, and I could name them."],
        insult: ["Oh, everyone is going to hear about that.", "Wow. Okay. I'll be sure to pass that along."],
        targetSecret: ["Me? I just listen. Now, do you want to know who everyone else is after?", "I couldn't possibly say. Much."],
        alliesSecret: ["I talk to everybody. It's the only way to know anything.", "A lady never tells. Usually."],
        dodge: ["Oh, I couldn't. Well. No. I couldn't.", "Ask me again when nobody's around."],
        accept: ["Deal. My lips are sealed. Mostly.", "Yes! This stays between us. And maybe one other person."],
    },
    hunter: {
        greet: ["Hey. What have you been up to in this game?", "You. Good. Somebody who actually plays."],
        small: ["Sure. You know what would be better? Winning something.", "Uh-huh. Comp's coming. You ready?"],
        compliment: ["Thanks. I work for it.", "Appreciated. Wish I could say it about everyone in here."],
        insult: ["Say it on the scoreboard.", "Big talk. What have you won?"],
        targetSecret: ["Whoever's been hiding all season. They know who they are.", "Somebody who hasn't earned their spot."],
        targetNoone: ["Anyone getting a free ride. You'll see."],
        dodge: ["I'd rather show you than tell you.", "Win something and I'll tell you."],
        accept: ["Deal. Pull your weight and we're good.", "Fine. But we earn it."],
        decline: ["Not until I've seen you fight for it."],
    },
    diplomat: {
        greet: ["Hello, you. How are you holding up?", "Good to see you. Truly."],
        small: ["That's a lovely way to look at it.", "I couldn't agree more."],
        compliment: ["That's very kind. I think the world of you too.", "Thank you. It means a lot, coming from you."],
        insult: ["I'm sorry you feel that way. No hard feelings on my side.", "I'll put that down to a long day."],
        targetSecret: ["I'd rather not put a name out there. It never helps.", "I'll go where the house goes. It's kinder that way."],
        targetNoone: ["Nobody. I'd like to leave here without an enemy."],
        alliesSecret: ["I like to think I get on with everyone.", "I'd never want anyone to feel left out by my answer."],
        dodge: ["Let's not put anyone on the spot.", "I think that's best left unsaid, don't you?"],
        accept: ["Gladly. And thank you for trusting me.", "It would be my pleasure."],
        decline: ["I'm flattered. Let me sit with it a while."],
    },
};

// A line for this reply, in this personality's voice. `key` keeps the choice stable; `{name}` is filled in.
export function talkLine(p: PersonalityId | undefined, reply: Reply, key: string, name: string = ""): string {
    const own = p ? VOICES[p][reply] : undefined;
    const lines = own && own.length > 0 && hash01(`${key}:own`) < 0.75 ? own : GENERIC[reply];
    return lines[Math.floor(hash01(key) * lines.length)].split("{name}").join(name);
}

// What to say about someone, from how the bot (acts like it) feels about them.
export function opinionReply(v: number): Reply {
    if (v > 0.55) return "opLove";
    if (v > 0.2) return "opLike";
    if (v > -0.2) return "opMeh";
    if (v > -0.55) return "opDislike";
    return "opHate";
}

// `bonded`: a final two or an alliance between them. Whatever they feel, they won't act like strangers.
export function feelingReply(v: number, bonded: boolean = false): Reply {
    if (bonded && v > -0.6 && v <= 0.25) return v > -0.25 ? "feelBonded" : "feelBondedWary";
    if (v > 0.6) return "feelClose";
    if (v > 0.25) return "feelFriendly";
    if (v > -0.25) return "feelNeutral";
    if (v > -0.6) return "feelWary";
    return "feelEnemy";
}

// Asked in a season with secret powers in it (see the talk panel).
export const POWER_QUESTION = "Do you have a secret power?";

// Questions players can tap instead of typing.
// Questions to pick from in the talk box (each one reads as what it says: see readMessage).
export const TALK_SUGGESTIONS = [
    "Hey, how are you?",
    "Are we good?",
    "Can I trust you?",
    "Who are you close to in here?",
    "Who are you targeting?",
    "Who are you voting for?",
    "Want to start an alliance?",
    "Final two?",
    "How's the game going for you?",
    "Think you can win the next comp?",
    "Do you miss home?",
];
