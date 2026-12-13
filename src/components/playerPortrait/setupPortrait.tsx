import React from "react";
import styled from "styled-components";
import { selectedColor } from "./houseguestPortraitController";
import { clampStat, Gender, GENDERS, MAX_STAT, MIN_STAT, STAT_INFO, Stats, statValue } from "../../model/playerProfile";
import { PERSONALITIES, PERSONALITY_IDS } from "../../playerMode/social/personality";

const EditPortrait = styled.div`
    padding: 5px;
    margin: 5px;
    border: 1px solid #9d9d9d;
    background-color: #9d9d9d;
    color: black;
    border-radius: 5px;
    font-weight: 600;
    width: 7rem;
    word-wrap: break-word;
`;

export const unselectable = `   -webkit-touch-callout: none;
-webkit-user-select: none;
-khtml-user-select: none;
-moz-user-select: none;
-ms-user-select: none;
user-select: none;`;

export const Noselect = styled.div`
    ${unselectable}
`;

export const PencilEmoji = "✎";

const XButton = styled(Noselect)`
    color: #300808;
    width: 50%;

    :active {
        color: #ff7133;
        background-color: #ffd8c7;
    }
    :hover {
        color: red;
        background-color: #ffe1ea;
    }
`;

const EditButton = styled(Noselect)`
    color: #300808;
    width: 50%;

    :active {
        color: #ff7133;
        background-color: #ffd8c7;
    }
    :hover {
        color: orange;
        background-color: #fff6e1;
    }
`;

const StatRow = styled.div`
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.8rem;
    margin-top: 2px;
`;

const StatInput = styled.input`
    width: 3em;
    font-size: 0.8rem;
    text-align: center;
    border: 1px solid #6d6d6d;
    border-radius: 3px;
`;

interface StatFieldProps {
    label: string;
    title: string;
    value: number;
    onChange: (n: number) => void;
}

function StatField(props: StatFieldProps) {
    return (
        <StatRow title={props.title}>
            <span>{props.label}</span>
            <StatInput
                type="number"
                min={MIN_STAT}
                max={MAX_STAT}
                value={props.value}
                onClick={(event) => event.stopPropagation()}
                onChange={(event) => props.onChange(clampStat(parseInt(event.target.value)))}
            />
        </StatRow>
    );
}

interface SetupPortraitProps {
    name: string;
    imageUrl: string;
    onDelete: () => void;
    onRename: () => void;
    onClick: () => void;
    selected: boolean;
    stats: Stats;
    onStatChange: (stat: keyof Stats, value: number) => void;
    gender?: Gender;
    onGenderChange: (gender: Gender | undefined) => void;
    // when they're a bot in a season you play: who they are (left out: a surprise, as usual)
    personality?: string;
    onPersonalityChange?: (personality: string | undefined) => void;
}

const PersonalitySelect = styled.select`
    width: 100%;
    font-size: 0.72rem;
    margin-top: 3px;
    border: 1px solid #6d6d6d;
    border-radius: 3px;
    background: white;
    color: black;
`;

interface SetupPortraitState {
    name: string;
}

export class SetupPortrait extends React.Component<SetupPortraitProps, SetupPortraitState> {
    public constructor(props: SetupPortraitProps) {
        super(props);
        this.state = { name: props.name };
    }

    public UNSAFE_componentWillReceiveProps(props: SetupPortraitProps) {
        this.setState({ name: props.name });
    }

    public render() {
        const style = this.props.selected ? { backgroundColor: selectedColor.toHex() } : {};
        return (
            <EditPortrait onClick={() => this.props.onClick()} style={style}>
                <div style={{ textAlign: "center" }}>
                    <div style={{ maxHeight: 20, display: "flex" }}>
                        <XButton
                            onDoubleClick={() => this.props.onDelete()}
                            onClick={(event) => event.stopPropagation()}
                        >
                            ✘
                        </XButton>
                        <EditButton
                            onClick={(event) => {
                                event.stopPropagation();
                                this.props.onRename();
                            }}
                        >
                            {PencilEmoji}
                        </EditButton>
                    </div>
                    <img src={this.props.imageUrl} style={{ width: 100, height: 100 }} alt="" />
                    <br />
                    <p>{this.state.name}</p>
                    <PersonalitySelect
                        aria-label={`Gender of ${this.state.name}`}
                        title="Gender: houseguests get on a little better with their own"
                        value={this.props.gender || ""}
                        onClick={(event) => event.stopPropagation()}
                        onChange={(event) => this.props.onGenderChange((event.target.value as Gender) || undefined)}
                    >
                        <option value="">Gender: not set</option>
                        {GENDERS.map((g) => (
                            <option key={g.id} value={g.id}>
                                {g.emoji} {g.label}
                            </option>
                        ))}
                    </PersonalitySelect>
                    {STAT_INFO.map((info) => (
                        <StatField
                            key={info.key}
                            label={`${info.emoji} ${info.label}`}
                            title={`${info.label} (${MIN_STAT}-${MAX_STAT}): higher means ${info.about}`}
                            value={statValue(this.props.stats, info.key)}
                            onChange={(n) => this.props.onStatChange(info.key, n)}
                        />
                    ))}
                    {this.props.onPersonalityChange && (
                        <PersonalitySelect
                            aria-label={`Personality of ${this.state.name}`}
                            title={
                                this.props.personality && (PERSONALITIES as any)[this.props.personality]
                                    ? (PERSONALITIES as any)[this.props.personality].blurb
                                    : "As a bot in a season you play: a personality picked for them, kept secret until the end"
                            }
                            value={this.props.personality || ""}
                            onClick={(event) => event.stopPropagation()}
                            onChange={(event) => this.props.onPersonalityChange!(event.target.value || undefined)}
                        >
                            <option value="">🎲 Surprise</option>
                            {PERSONALITY_IDS.map((id) => (
                                <option key={id} value={id}>
                                    {PERSONALITIES[id].emoji} {PERSONALITIES[id].label}
                                </option>
                            ))}
                        </PersonalitySelect>
                    )}
                </div>
            </EditPortrait>
        );
    }
}
