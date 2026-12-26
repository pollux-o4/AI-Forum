import type { Carried } from "../protocol/board";
import type { ForumBlueprint } from "../protocol/forum";
import { STAGE_GUIDES } from "../protocol/stages";
import { Guide } from "../ui/Guide";
import { CarriedNote } from "./CarriedNote";

interface ForumIntroProps {
  blueprint: ForumBlueprint;
  carried?: Carried;
}

/** 아직 정리할 쟁점이 없을 때 앞으로 일어날 일을 알려 준다. */
export function ForumIntro({ blueprint, carried }: ForumIntroProps) {
  return (
    <section aria-label="진행 안내" className="card flex flex-col gap-5 p-5! sm:p-6!">
      <h2 className="title">이렇게 진행돼요</h2>
      <Guide
        steps={blueprint.phases.map(({ id, title, stage }) => ({
          id,
          title,
          body: STAGE_GUIDES[stage],
        }))}
      />
      {carried ? <CarriedNote carried={carried} /> : null}
    </section>
  );
}
