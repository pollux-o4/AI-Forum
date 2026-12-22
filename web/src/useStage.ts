import { type RefObject, useEffect, useRef, useState } from "react";
import type {
  ActorSelection,
  SessionSnapshot,
  StageCommand,
  StageEvent,
  VenueTheme,
} from "./protocol/forum";
import { parsePlacement } from "./stage/cast/blocking";
import { mountPixelStage, type StageHandle } from "./stage/pixelStage";
import { readLocal, writeLocal } from "./storage";

const placementKey = (sessionId: string) => `ai-forum:placement:${sessionId}`;

const loadPlacement = (sessionId: string) => parsePlacement(readLocal(placementKey(sessionId)));

interface StageInput {
  snapshot: SessionSnapshot | null;
  venue: VenueTheme | null;
  replayEvent: StageEvent | null;
  onCommand: (command: StageCommand) => void;
}

/** React 상태와 무대 엔진을 잇는다. 무대는 한 번만 만들고 이후에는 값만 전달한다. */
export function useStage(host: RefObject<HTMLElement | null>, input: StageInput) {
  const { snapshot, venue, replayEvent } = input;
  const stage = useRef<StageHandle | null>(null);
  const onCommand = useRef(input.onCommand);
  onCommand.current = input.onCommand;
  const [selection, setSelection] = useState<ActorSelection | null>(null);
  const [moved, setMoved] = useState(false);
  const sessionId = snapshot?.session.id;

  useEffect(() => {
    if (!host.current) return;
    const handle = mountPixelStage(host.current, {
      loadPlacement,
      onSelect: setSelection,
      onCommand: (command) => onCommand.current(command),
      onPlacementChange: (id, placement) => {
        const hasMoved = Object.keys(placement).length > 0;
        writeLocal(placementKey(id), hasMoved ? placement : null);
        setMoved(hasMoved);
      },
    });
    stage.current = handle;
    return () => {
      stage.current = null;
      handle.destroy();
    };
  }, [host]);

  useEffect(() => {
    if (snapshot) stage.current?.show(snapshot);
  }, [snapshot]);
  useEffect(() => stage.current?.setVenue(venue), [venue]);
  useEffect(() => stage.current?.review(replayEvent), [replayEvent]);
  useEffect(() => {
    setSelection(null);
    setMoved(sessionId ? Object.keys(loadPlacement(sessionId)).length > 0 : false);
  }, [sessionId]);

  return {
    selection,
    moved,
    clearSelection: () => setSelection(null),
    cheer: () => stage.current?.cheer(),
    resetPlacement: () => stage.current?.resetPlacement(),
  };
}
