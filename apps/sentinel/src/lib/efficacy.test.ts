import { describe, expect, it } from "vitest";
import { getProductProof } from "@nexora/registry";
import { ROUTINE_LINES, runLinegistBenchmark } from "./efficacy";

describe("Linegist efficacy benchmark", () => {
  const result = runLinegistBenchmark();

  it("finds every planted incident", () => {
    expect(result.incidentsFound).toBe(result.incidents);
  });

  it("flags almost none of the routine lines", () => {
    expect(result.routineFlagged / ROUTINE_LINES).toBeLessThan(0.01);
  });

  it("matches the published proof record", () => {
    const proof = getProductProof("sentinel");
    expect(proof?.measured).toEqual(result);
    expect(proof?.headline).toBe(`${result.incidentsFound} / ${result.incidents}`);
    expect(proof?.headline_label).toContain(result.totalLines.toLocaleString("en-US"));
  });
});
