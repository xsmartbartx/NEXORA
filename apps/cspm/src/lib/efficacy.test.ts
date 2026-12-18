import { describe, expect, it } from "vitest";
import { getProductProof } from "@nexora/registry";
import { runCspmBenchmark } from "./efficacy";

describe("CSPM efficacy benchmark", () => {
  const result = runCspmBenchmark();

  it("catches every labelled misconfiguration with the expected rule", () => {
    expect(result.detected).toBe(result.misconfigurations);
  });

  it("flags none of the clean resources", () => {
    expect(result.falsePositives).toBe(0);
  });

  it("matches the published proof record", () => {
    expect(getProductProof("cspm")?.measured).toEqual(result);
  });
});
