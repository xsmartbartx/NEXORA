import { describe, expect, it } from "vitest";
import { reconcileIntervalMs } from "./plan-reconciler";

describe("reconcileIntervalMs", () => {
  it("defaults to six hours", () => {
    expect(reconcileIntervalMs(undefined)).toBe(360 * 60_000);
    expect(reconcileIntervalMs("")).toBe(360 * 60_000);
  });

  it("is switched off by 0 or anything that is not a positive number", () => {
    expect(reconcileIntervalMs("0")).toBeNull();
    expect(reconcileIntervalMs("-5")).toBeNull();
    expect(reconcileIntervalMs("soon")).toBeNull();
  });

  it("never runs more often than every five minutes", () => {
    expect(reconcileIntervalMs("1")).toBe(5 * 60_000);
    expect(reconcileIntervalMs("30")).toBe(30 * 60_000);
  });
});
