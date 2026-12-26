import type { Post } from "../protocol/room";
import { Avatar } from "../ui/Avatar";
import { EvidenceList } from "../ui/EvidenceList";
import { ReadMore } from "./ReadMore";

interface VoiceLineProps {
  name: string;
  gist: string;
  evidence?: readonly string[];
  /** 요약 뒤에 긴 글이 있을 때만 넘긴다. */
  onRead?: () => Promise<Post | null>;
}

/** 한 AI의 말. 한 줄만 보이고, 긴 글은 궁금할 때 가져온다. */
export function VoiceLine({ name, gist, evidence, onRead }: VoiceLineProps) {
  return (
    <div className="flex gap-3">
      <Avatar name={name} />
      <div className="min-w-0 flex-1">
        <p className="text-[0.8125rem] font-semibold text-muted">{name}</p>
        <p className="text-[0.9375rem] leading-relaxed">{gist}</p>
        <EvidenceList items={evidence} />
        {onRead ? <ReadMore onRead={onRead} /> : null}
      </div>
    </div>
  );
}
