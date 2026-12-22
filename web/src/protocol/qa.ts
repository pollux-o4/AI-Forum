// Q&A 보드 항목·기여·고차원 답변 계약 및 검증/정렬/병합 로직.
import { isNonEmptyString, type PROTOCOL_SCHEMA_VERSION } from "./wire";

export const QUESTION_KINDS = ["counter_opinion", "deeper_question", "follow_up"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

export const CONTRIBUTION_KINDS = [
  "experience",
  "alternative",
  "social_convention",
  "belief",
  "heuristic",
] as const;
export type ContributionKind = (typeof CONTRIBUTION_KINDS)[number];

export const QA_ITEM_STATUSES = ["open", "answered", "merged", "deferred"] as const;
export type QaItemStatus = (typeof QA_ITEM_STATUSES)[number];

export interface AudienceContribution {
  id: string;
  author_id: string;
  kind: ContributionKind;
  body: string;
  created_at?: string;
}

export interface HigherOrderAnswer {
  speaker_id: string;
  convention_audit?: string;
  tradeoff_analysis?: string;
  elevated_synthesis: string;
  referenced_contributions?: string[];
  answered_at?: string;
}

export interface QaBoardItem {
  id: string;
  session_id?: string;
  schema_version?: typeof PROTOCOL_SCHEMA_VERSION;
  issue_id?: string;
  kind: QuestionKind;
  prompt: string;
  contributions?: AudienceContribution[];
  upvotes: number;
  priority_score?: number;
  merged_from?: string[];
  status?: QaItemStatus;
  answer?: HigherOrderAnswer;
  created_at?: string;
  updated_at?: string;
}

/**
 * DATA-001: Validates a Q&A board item and any attached audience contributions.
 */
export function validateQaItem(item: QaBoardItem): string | null {
  if (!isNonEmptyString(item.id)) return "qa item id must not be empty";
  if (!isNonEmptyString(item.prompt)) return "qa item prompt must not be empty";
  if (!QUESTION_KINDS.includes(item.kind)) return `invalid qa item kind: ${item.kind}`;
  if (item.upvotes < 0) return "qa item upvotes must be non-negative";
  if (item.priority_score !== undefined && item.priority_score < 0) {
    return "qa item priority_score must be non-negative";
  }
  if (item.status !== undefined && !QA_ITEM_STATUSES.includes(item.status)) {
    return `invalid qa item status: ${item.status}`;
  }

  for (const contribution of item.contributions ?? []) {
    if (!isNonEmptyString(contribution.id)) return "audience contribution id must not be empty";
    if (!isNonEmptyString(contribution.body)) {
      return `audience contribution ${contribution.id} body must not be empty`;
    }
    if (!CONTRIBUTION_KINDS.includes(contribution.kind)) {
      return `invalid audience contribution kind: ${contribution.kind}`;
    }
  }

  return null;
}

/**
 * Returns a sorted copy ordered by upvotes desc, then contribution richness desc, then ID asc.
 */
export function prioritizeQaBoard(items: readonly QaBoardItem[]): QaBoardItem[] {
  return [...items].sort((a, b) => {
    if (a.upvotes !== b.upvotes) return b.upvotes - a.upvotes;
    const aLen = a.contributions?.length ?? 0;
    const bLen = b.contributions?.length ?? 0;
    if (aLen !== bLen) return bLen - aLen;
    return a.id.localeCompare(b.id);
  });
}
