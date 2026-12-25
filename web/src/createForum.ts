import type { NewForum } from "./protocol/newForum";
import type { HomeClient } from "./sync/homeClient";

/** 만들고 바로 시작한다. 시작만 실패하면 만든 포럼에서 다시 시작할 수 있으므로 그리로 간다. */
export async function createForum(client: HomeClient, input: NewForum): Promise<string> {
  const { session } = await client.createSession({
    control_mode: "auto_mode",
    preset_id: input.starterId,
    topic: input.topic,
    venue_theme: input.venueTheme,
    participants: input.participants,
    engine: input.engine,
  });
  await client.startSession(session.id).catch(() => null);
  return session.id;
}
