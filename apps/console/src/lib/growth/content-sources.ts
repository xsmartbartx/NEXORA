/**
 * What `growth_content_versions.source_refs` holds: where a version's text comes from. An AI draft
 * names its model, and every source a person added is one line of text, usually a link.
 */
export interface AiDraftRef {
  kind: "ai_generation";
  provider: string;
  model: string;
  generatedAt: string;
  /** The model reached its length limit, so the text stops before its end. */
  truncated?: boolean;
}
interface SourceRef {
  kind: "source";
  text: string;
}
export type ContentSourceRef = AiDraftRef | SourceRef;

const MAX_SOURCES = 30;
const MAX_SOURCE_LENGTH = 500;

/** One source per line, without empty lines and repeats. */
export function parseSources(raw: string): SourceRef[] {
  const lines = raw.split("\n").map((line) => line.trim().slice(0, MAX_SOURCE_LENGTH));
  return [...new Set(lines.filter(Boolean))]
    .slice(0, MAX_SOURCES)
    .map((text) => ({ kind: "source", text }));
}

const hasKind = (value: unknown, kind: string): boolean =>
  typeof value === "object" && value !== null && "kind" in value && value.kind === kind;

export function readSourceRefs(value: unknown): { ai: AiDraftRef | null; sources: string[] } {
  const refs: unknown[] = Array.isArray(value) ? value : [];
  return {
    ai: (refs.find((ref) => hasKind(ref, "ai_generation")) as AiDraftRef | undefined) ?? null,
    sources: refs.filter((ref) => hasKind(ref, "source")).map((ref) => (ref as SourceRef).text),
  };
}

/** The references of a version that a person edited from `previous`: still AI-assisted, if it was. */
export function revisedSourceRefs(previous: unknown, sources: string): ContentSourceRef[] {
  const { ai } = readSourceRefs(previous);
  // The person has seen where the text stopped, so the note about it does not follow the text.
  return [...(ai ? [{ ...ai, truncated: undefined }] : []), ...parseSources(sources)];
}

/** Whether Claude stopped because it ran out of output tokens. */
export function isTruncated(raw: unknown): boolean {
  return (
    typeof raw === "object" &&
    raw !== null &&
    "stop_reason" in raw &&
    raw.stop_reason === "max_tokens"
  );
}
