import { useState } from "react";
import { App } from "../src/App";
import { fakeConnection, type Situation } from "./fakeForum";

/** 실제 앱을 주어진 상황에서 시작한다. */
export function ForumScenario(situation: Situation) {
  const [connect] = useState(() => () => fakeConnection(situation));
  return <App connect={connect} />;
}
