import { GameState, Houseguest, MutableGameState, getById, nonEvictedHousguestsSplit } from "../../../model";
import { Scene } from "./scene";
import { rng } from "../../../utils";
import { ProfileHouseguest } from "../../memoryWall";
import { castEvictionVote, castVoteToSave, NumberWithLogic } from "../../../utils/ai/aiApi";
import { Portraits } from "../../playerPortrait/portraits";
import { NextEpisodeButton } from "../../nextEpisodeButton/nextEpisodeButton";
import React from "react";
import { CenteredBold, Centered } from "../../layout/centered";
import { DividerBox } from "../../layout/box";
import { NomineeVote, NormalVote, HoHVote, SaveVote, VoteType } from "../../../model/logging/voteType";
import { evictHouseguest } from "../utilities/evictHouseguest";
import { listNames, listVotes } from "../../../utils/listStrings";
import { EvictionReveal, suspense, tieLines, verdictLines } from "./evictionReveal";

function getHighestIndicies(numbers: number[]): number[] {
    const highest = Math.max(...numbers);
    const highestIndicies = numbers.reduce((acc: any[], cur, i) => {
        if (cur === highest) {
            acc.push(i);
        }
        return acc;
    }, []);
    return highestIndicies;
}

export interface TieBreaker {
    hg: Houseguest;
    text: string;
    voteType: (id: number) => VoteType;
}

interface EvictionSceneOptions {
    votingTo: "Save" | "Evict";
    doubleEviction?: boolean;
    tieBreaker?: TieBreaker;
    splitIndex?: number;
    nomineesCanVote?: boolean;
    forcedVotes?: { [voterId: number]: number }; // player mode: voterId -> nominee id
    forcedTieBreak?: number; // player mode: nominee id chosen by the human tie breaker
    hideVoters?: boolean; // player mode: show only vote counts, not who voted for whom
    voteAdjustments?: { [nomineeId: number]: number }; // player mode: extra votes (+) and nullified votes (-)
    adjustmentNotes?: string[]; // player mode: announced with the result ("An extra vote was cast.")
    secretTieBreaker?: boolean; // player mode: the tie breaker's identity is a secret
    hostReveal?: boolean; // player mode: the host reads the result out first, with a pause before the name
}

function forcedLogic(nominees: Houseguest[], nomineeId: number): NumberWithLogic {
    const decision = nominees.findIndex((hg) => hg.id === nomineeId);
    if (decision < 0) throw new Error("Forced vote for a houseguest who is not an option.");
    return { decision, reason: "" };
}

export function generateEvictionScene(
    initialGameState: GameState,
    hohArray: Houseguest[],
    nominees: Houseguest[],
    options: EvictionSceneOptions
): [GameState, Scene] {
    const doubleEviction = options.doubleEviction || false;
    const castVote: (hero: Houseguest, noms: Houseguest[], gameState: GameState) => NumberWithLogic =
        options.votingTo === "Save" ? castVoteToSave : castEvictionVote;
    let newGameState = new MutableGameState(initialGameState);
    newGameState.currentLog.votingTo = options.votingTo;
    nominees = rng().shuffle(nominees);
    const votes: Array<ProfileHouseguest[]> = nominees.map((_) => []);
    let lastVoter: Houseguest;
    let outOf = 0;
    const nonVoters = new Set<number>();
    const votesOfNominees: { [id: number]: string } = {};
    !options.nomineesCanVote && nominees.forEach((hg) => nonVoters.add(hg.id));
    hohArray.forEach((h) => nonVoters.add(h.id));
    nonEvictedHousguestsSplit(options.splitIndex, newGameState).forEach((voter) => {
        if (!nonVoters.has(voter.id)) {
            const forced = options.forcedVotes && options.forcedVotes[voter.id];
            const logic =
                forced !== undefined ? forcedLogic(nominees, forced) : castVote(voter, nominees, newGameState);
            const result: ProfileHouseguest = { ...voter };
            result.tooltip = logic.reason;
            newGameState.currentLog.votes[voter.id] =
                options.votingTo === "Evict"
                    ? new NormalVote(nominees[logic.decision].id)
                    : new SaveVote(nominees[logic.decision].id);
            votes[logic.decision].push(result);
            options.nomineesCanVote &&
                nominees.some((nom) => nom.id === voter.id) &&
                (votesOfNominees[voter.id] = getById(newGameState, nominees[logic.decision].id).name);
            lastVoter = voter;
            outOf++;
        }
    });
    const voteCounts: number[] = votes.map(
        (vote, i) => Math.max(0, vote.length + ((options.voteAdjustments && options.voteAdjustments[nominees[i].id]) || 0))
    );
    const pluralities = getHighestIndicies(voteCounts);
    newGameState.currentLog.outOf = outOf;
    if (outOf === 1) {
        newGameState.currentLog.soleVoter = lastVoter!!.name;
    } else if (outOf === 0) {
        // special case when there are only 3 hgs left and the hoh is the only one who can vote
        newGameState.currentLog.soleVoter = hohArray[0].name;
    }
    let tieVote = pluralities.length > 1;
    let tieBreaker = { decision: -1, reason: "" };
    const tieBreakerHg = options.tieBreaker ? options.tieBreaker.hg : hohArray[0];
    if (tieVote) {
        newGameState.currentLog.outOf++;
        const tiedNominees = pluralities.map((p) => nominees[p]);
        tieBreaker =
            options.forcedTieBreak !== undefined
                ? forcedLogic(tiedNominees, options.forcedTieBreak)
                : castVote(tieBreakerHg!, tiedNominees, newGameState);
        const tiebreakerDecision = nominees[pluralities[tieBreaker.decision]].id;
        newGameState.currentLog.votes[tieBreakerHg!.id] = options.tieBreaker
            ? options.tieBreaker.voteType(tiebreakerDecision)
            : new HoHVote(tiebreakerDecision);
    }
    let evictees: Houseguest[] = [];
    const zeroZeroTie = tieBreaker.decision > -1 && voteCounts[pluralities[tieBreaker.decision]] === 0;
    if (options.votingTo === "Evict") {
        // voting to evict
        if (tieBreaker.decision > -1) {
            // there was a tie
            evictees.push(nominees[pluralities[tieBreaker.decision]]);
            newGameState.currentLog.votesInMajority = voteCounts[pluralities[tieBreaker.decision]] + 1;
        } else {
            // there wasn't a tie
            evictees.push(nominees[pluralities[0]]);
            newGameState.currentLog.votesInMajority = voteCounts[pluralities[0]];
        }
    } else {
        // voting to save
        if (tieBreaker.decision > -1) {
            // there was a tie
            const safe = nominees[pluralities[tieBreaker.decision]];
            newGameState.currentLog.votesInMajority = voteCounts[pluralities[tieBreaker.decision]] + 1;
            nominees.forEach((nom) => {
                if (nom.id !== safe.id) {
                    evictees.push(nom);
                }
            });
        } else {
            // there wasn't a tie
            const safe = nominees[pluralities[0]];
            newGameState.currentLog.votesInMajority = voteCounts[pluralities[0]];
            nominees.forEach((nom) => {
                if (nom.id !== safe.id) {
                    evictees.push(nom);
                }
            });
        }
    }
    const evicteesSet = new Set<number>(evictees.map((hg) => hg.id));
    nominees.forEach((nom) => {
        newGameState.currentLog.votes[nom.id] = new NomineeVote(
            evicteesSet.has(nom.id),
            options.nomineesCanVote ? votesOfNominees[nom.id] : undefined
        );
    });

    const votesPerEvictee: any = {};
    nominees.forEach((hg, i) => {
        if (!evicteesSet.has(hg.id)) return;
        votesPerEvictee[hg.id] = voteCounts[i] + (tieBreaker.decision === i ? 1 : 0);
    });

    if (options.votingTo === "Evict") evictees.sort((a, b) => votesPerEvictee[b.id] - votesPerEvictee[a.id]);
    else evictees.sort((a, b) => votesPerEvictee[a.id] - votesPerEvictee[b.id]);

    evictees.forEach((evictee) => {
        newGameState = evictHouseguest(newGameState, evictee.id);
        evictee.isJury = getById(newGameState, evictee.id).isJury;
    });
    const isUnanimous = voteCounts.filter((n) => n !== 0).length === 1;
    const voteCountText = isUnanimous
        ? "By a unanimous vote..."
        : `By a vote of ${listVotes(voteCounts.map((v) => `${v}`))}...`;

    const compWinner = options.tieBreaker ? options.tieBreaker.text : "current Head of Household";
    const soleVoteText = `${
        tieBreakerHg!.name
    }, as ${compWinner}, you must cast the sole vote to ${options.votingTo.toLowerCase()}.`;

    const displayHoH: ProfileHouseguest = { ...tieBreakerHg! };
    displayHoH.tooltip = tieBreaker.reason;
    const margin = doubleEviction ? { marginTop: 200 } : {};
    const secretSoleVote = `As the ${compWinner}, whose identity is still a secret, you must cast the sole vote to ${options.votingTo.toLowerCase()}.`;
    const reveal =
        options.hostReveal && options.votingTo === "Evict" && evictees.length === 1
            ? tieVote
                ? tieLines(
                      options.secretTieBreaker ? secretSoleVote : soleVoteText,
                      `"I vote to evict ${evictees[0].name}."`,
                      evictees[0].name,
                      suspense()
                  )
                : verdictLines(voteCountText, evictees[0].name, suspense())
            : null;
    // Continue is there all along (the result can be skipped past, like any scene)
    const wrap = (el: JSX.Element) =>
        reveal ? (
            <div>
                <EvictionReveal lines={reveal}>{el}</EvictionReveal>
                <NextEpisodeButton />
            </div>
        ) : (
            <div>
                {el}
                <NextEpisodeButton />
            </div>
        );
    const scene = new Scene({
        title: "Live Eviction",
        gameState: initialGameState,
        content: wrap(
            <div style={margin}>
                {!zeroZeroTie && <CenteredBold>{voteCountText}</CenteredBold>}
                {!zeroZeroTie && (
                    <div className="columns is-centered">
                        {votes.map((voters, i) => (
                            <DividerBox className="column" key={`voters${i}`}>
                                {options.hideVoters ? (
                                    <CenteredBold>{`${voteCounts[i]} vote${voteCounts[i] === 1 ? "" : "s"} to ${options.votingTo.toLowerCase()} ${nominees[i].name}`}</CenteredBold>
                                ) : (
                                    <Portraits houseguests={voters} centered={true} />
                                )}
                            </DividerBox>
                        ))}
                    </div>
                )}
                {(options.adjustmentNotes || []).map((note, i) => (
                    <Centered key={`note${i}`}>{note}</Centered>
                ))}
                {tieVote && (
                    <div>
                        {!zeroZeroTie && <CenteredBold> We have a tie.</CenteredBold>}
                        <Centered>
                            {options.secretTieBreaker ? secretSoleVote : soleVoteText}
                        </Centered>
                        {!options.secretTieBreaker && <Portraits houseguests={[displayHoH]} centered={true} />}
                        <CenteredBold>
                            I vote to {options.votingTo.toLowerCase()}
                            {` ${nominees[pluralities[tieBreaker.decision]].name}.`}
                        </CenteredBold>
                    </div>
                )}
                <Portraits
                    houseguests={nominees.map((_hg) => {
                        const hg: ProfileHouseguest = { ...getById(initialGameState, _hg.id) };
                        if (evicteesSet.has(_hg.id)) hg.isEvicted = true;
                        return hg;
                    })}
                    centered={true}
                />
                {options.votingTo === "Save" && (
                    <CenteredBold>{`${listNames(
                        nominees.filter((nom) => !evicteesSet.has(nom.id)).map((hg) => hg.name)
                    )}... you are safe.`}</CenteredBold>
                )}
                <CenteredBold>{`${options.votingTo === "Save" ? "That means " : ""}${listNames(
                    evictees.map((hg) => hg.name)
                )}... you have been evicted from the house.`}</CenteredBold>
            </div>
        ),
    });
    return [newGameState, scene];
}
