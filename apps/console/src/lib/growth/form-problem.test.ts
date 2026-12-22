import { describe, expect, it } from "vitest";
import { FormProblem, formProblem } from "./form-problem";

const failing = (error: Error) => async () => {
  throw error;
};

describe("formProblem", () => {
  it("returns only what the person can put right", async () => {
    expect(await formProblem(async () => {})).toBeNull();
    expect(await formProblem(failing(new FormProblem("Name is required")))).toBe(
      "Name is required",
    );
    await expect(formProblem(failing(new Error("connection refused")))).rejects.toThrow(
      "connection refused",
    );
  });
});
