import { describe, expect, it } from "vitest";
import {
  type AiDraftRef,
  isTruncated,
  parseSources,
  readSourceRefs,
  revisedSourceRefs,
} from "./content-sources";

const draft: AiDraftRef = {
  kind: "ai_generation",
  provider: "nexora_gateway",
  model: "claude-haiku-5-5",
  generatedAt: "2026-12-22T00:00:00.000Z",
};

describe("content sources", () => {
  it("reads one source per line, once", () => {
    expect(
      parseSources(" https://a.example \n\nInterview, 12 December\nhttps://a.example"),
    ).toEqual([
      { kind: "source", text: "https://a.example" },
      { kind: "source", text: "Interview, 12 December" },
    ]);
  });

  it("limits how many and how long", () => {
    const many = Array.from({ length: 40 }, (_, index) => `${index} ${"a".repeat(600)}`).join("\n");
    const sources = parseSources(many);
    expect(sources).toHaveLength(30);
    expect(sources[0]!.text).toHaveLength(500);
  });

  it.each([null, undefined, "text", {}, [null, "text", { kind: "other" }]])(
    "reads %j as no sources",
    (value) => expect(readSourceRefs(value)).toEqual({ ai: null, sources: [] }),
  );

  it("an edited AI draft stays marked as one, with the sources of the new version", () => {
    const previous = [
      { ...draft, truncated: true },
      { kind: "source", text: "old" },
    ];
    expect(readSourceRefs(revisedSourceRefs(previous, "new"))).toEqual({
      ai: draft,
      sources: ["new"],
    });
    expect(revisedSourceRefs([], "")).toEqual([]);
  });

  it("knows a draft that ran out of tokens", () => {
    expect(isTruncated({ stop_reason: "max_tokens" })).toBe(true);
    expect(isTruncated({ stop_reason: "end_turn" })).toBe(false);
    expect(isTruncated(null)).toBe(false);
  });
});
