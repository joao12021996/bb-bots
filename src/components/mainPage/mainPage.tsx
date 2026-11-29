import "./bulma.scss";
import React from "react";
import { Sidebar } from "../sidebar/sidebar";
import { ContactLink, PrivacyLink, Topbar } from "../topbar/topBar";
import { SiteMenus } from "../topbar/otherGames";
import { MainContentArea } from "./mainContentArea";
import { MainPageController } from "./mainPageController";

interface MainPageProps {
    controller: MainPageController;
}

interface MainPageState {
    fullscreen: boolean;
}

export class MainPage extends React.Component<MainPageProps, MainPageState> {
    public constructor(props: MainPageProps) {
        super(props);
        this.state = { fullscreen: false };
        props.controller.inject(this);
    }
    public componentDidMount() {
        this.props.controller.subscribe();
    }
    public componentWillUnmount() {
        this.props.controller.unsubscribe();
    }

    public render() {
        const fullscreen = this.state.fullscreen;
        const hideOnFullscreen = { display: fullscreen ? "none" : "" };
        const wrapperStyle = fullscreen
            ? { margin: "auto" }
            : { margin: "auto", maxWidth: 1480, overflow: "hidden" };
        return (
            <div style={wrapperStyle}>
                <Topbar style={hideOnFullscreen} />
                <div className="columns">
                    <Sidebar hidden={fullscreen} />

                    <div className="column" style={{ overflowX: "hidden" }}>
                        <MainContentArea />
                    </div>
                </div>
                <footer className="bbb-footer" style={hideOnFullscreen}>
                    <ContactLink />
                    <span aria-hidden="true"> · </span>
                    <PrivacyLink />
                    <SiteMenus />
                </footer>
            </div>
        );
    }
}
