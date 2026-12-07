import { describe, expect, it } from "vitest";
import {
  GROWTH_AGENT_CATALOG,
  parseStrategyAgentJson,
  validateStrategyAgentPayload,
} from "./index";

describe("Growth Intelligence Strategy Agent", () => {
  it("parses a JSON object returned inside a fenced block", () => {
    expect(
      parseStrategyAgentJson(
        ' \u0060\u0060\u0060json\n{"recommendations":[]}\n\u0060\u0060\u0060 ',
      ),
    ).toEqual({
      recommendations: [],
    });
  });

  it("rejects malformed JSON", () => {
    expect(() => parseStrategyAgentJson('{"recommendations":,}')).toThrow(
      "Strategy Agent returned malformed JSON",
    );
  });

  it("accepts only recommendations tied to the supplied fit assessments", () => {
    const candidates = validateStrategyAgentPayload(
      {
        recommendations: [
          {
            sourceFitId: "fit-1",
            category: "evidence_gap",
            title: "Validate buying urgency",
            recommendation: "Interview relevant buying roles and document evidence.",
            rationale: "Urgency is currently unknown in the source assessment.",
            confidence: "low",
          },
          {
            sourceFitId: "foreign-fit",
            category: "positioning",
            title: "Ignore tenant boundary",
            recommendation: "This must be discarded.",
            rationale: "Not part of this request.",
            confidence: "high",
          },
        ],
      },
      ["fit-1"],
    );

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.sourceFitId).toBe("fit-1");
  });

  it("discards invalid categories and duplicate fit/category pairs", () => {
    const valid = {
      sourceFitId: "fit-1",
      category: "positioning",
      title: "Clarify the buyer message",
      recommendation: "Test two value propositions with interview participants.",
      rationale: "The evidence indicates a positioning uncertainty.",
      confidence: "medium",
    };
    const candidates = validateStrategyAgentPayload(
      {
        recommendations: [
          valid,
          { ...valid, title: "Duplicate candidate" },
          { ...valid, category: "send_email" },
        ],
      },
      ["fit-1"],
    );

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.title).toBe(valid.title);
  });

  it("limits the active agent surface to governed capabilities", () => {
    expect(
      GROWTH_AGENT_CATALOG.filter((agent) => agent.status === "active").map((agent) => agent.key),
    ).toEqual(["strategy"]);
    expect(GROWTH_AGENT_CATALOG.find((agent) => agent.key === "orchestrator")?.status).toBe(
      "foundation",
    );
  });
});
