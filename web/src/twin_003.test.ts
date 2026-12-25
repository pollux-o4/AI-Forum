// 검증: TWIN-003. 서버 규칙(일시정지면 말하지 않고, 자동 진행이면 스스로 말한다)을 흉내 낸 포럼에 화면의 계획을 보낸다.
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { isPlaying, type PlaybackStep, toPlay, toSpeakOnce, toStop } from "./playback";
import type { ControlMode, SessionStatus } from "./protocol/forum";
import { runFeature } from "./testGherkin";

class Forum {
  speeches = 0;
  private heard = 0;
  constructor(
    public status: SessionStatus = "running",
    public control_mode: ControlMode = "auto_mode",
  ) {}
  send(steps: PlaybackStep[]) {
    for (const step of steps) {
      if ("mode" in step) this.control_mode = step.mode;
      else this.status = step.signal === "pause" ? "paused" : "running";
      this.tick();
    }
  }
  /** 서버가 스스로 넘기는 한 박자. */
  tick() {
    if (isPlaying(this)) this.speeches += 1;
  }
  speakOnce() {
    this.send(toSpeakOnce(this));
    if (this.status === "running") this.speeches += 1;
  }
  /** 마지막으로 물은 뒤 늘어난 발언. */
  fresh() {
    const count = this.speeches - this.heard;
    this.heard = this.speeches;
    return count;
  }
}

const MODES: ControlMode[] = ["auto_mode", "manual_intervention"];

runFeature<{ forum: Forum }>(
  "TWIN-003",
  "behavior/TWIN-003--playback.md",
  () => ({ forum: new Forum() }),
  {
    "재생 중인 포럼이 있다": (world) => {
      world.forum = new Forum();
    },
    "멈춘 포럼이 있다": (world) => {
      world.forum = new Forum("running", "manual_intervention");
    },
    "일시정지된 포럼이 있다": (world) => {
      world.forum = new Forum("paused");
    },
    멈춘다: ({ forum }) => forum.send(toStop(forum)),
    재생한다: ({ forum }) => forum.send(toPlay(forum)),
    "다음 발언을 누른다": ({ forum }) => forum.speakOnce(),
    "연사를 지목한다": ({ forum }) => forum.speakOnce(),
    "발언이 {}개 늘어난다": ({ forum }, count) => expect(forum.fresh()).toBe(Number(count)),
    "발언은 늘지 않는다": ({ forum }) => {
      forum.fresh();
      forum.tick();
      expect(forum.fresh()).toBe(0);
    },
    "포럼은 멈춰 있다": ({ forum }) => expect(isPlaying(forum)).toBe(false),
    "포럼은 재생 중이다": ({ forum }) => expect(isPlaying(forum)).toBe(true),
  },
);

it("twin_003 어떤 상태에서 어떤 순서로 눌러도 단추의 뜻이 지켜진다", () => {
  const press = fc.constantFrom("play", "stop", "next");
  fc.assert(
    fc.property(
      fc.constantFrom<SessionStatus>("running", "paused"),
      fc.constantFrom(...MODES),
      fc.array(press, { minLength: 1, maxLength: 8 }),
      (status, mode, presses) => {
        const forum = new Forum(status, mode);
        for (const button of presses) {
          const was = isPlaying(forum);
          forum.fresh();
          if (button === "play") forum.send(toPlay(forum));
          else if (button === "stop") forum.send(toStop(forum));
          else forum.speakOnce();
          expect(isPlaying(forum)).toBe(button === "next" ? was : button === "play");
          if (button === "next") expect(forum.fresh()).toBe(1);
        }
      },
    ),
  );
});
