// 장소별 장면 보관소. 굽는 일을 여러 조각으로 나눠, 그동안에도 화면과 입력이 멈추지 않게 한다.
import type { VenueTheme } from "../../protocol/forum";
import { VENUES } from ".";
import { bakeScene, type VenueScene } from "./scene";

const ready = new Map<VenueTheme, VenueScene>();
const pending = new Map<VenueTheme, Promise<VenueScene>>();

/** 밀린 입력과 그리기를 먼저 처리하게 한다. setTimeout과 달리 최소 지연이 붙지 않는다. */
const giveWay = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

async function bake(id: VenueTheme): Promise<VenueScene> {
  const steps = bakeScene(VENUES[id]);
  for (;;) {
    const step = steps.next();
    if (step.done) {
      ready.set(id, step.value);
      return step.value;
    }
    await giveWay();
  }
}

export function readyScene(id: VenueTheme): VenueScene | null {
  return ready.get(id) ?? null;
}

export function prepareScene(id: VenueTheme): Promise<VenueScene> {
  let scene = pending.get(id);
  if (!scene) {
    scene = bake(id);
    pending.set(id, scene);
  }
  return scene;
}
