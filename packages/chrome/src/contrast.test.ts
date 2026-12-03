import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("../scripts/contrast.mjs", import.meta.url));

describe("design tokens", () => {
  it("pass every WCAG 2.2 AA contrast pair the design language uses", () => {
    const run = spawnSync(process.execPath, [script, "--check"], { encoding: "utf8" });
    // The script prints one summary line and a FAIL line per failing pair.
    expect(run.stdout).toMatch(/Checked \d+ pairs: \d+ pass, 0 fail\./);
    expect(run.status, run.stdout + run.stderr).toBe(0);
  });
});
