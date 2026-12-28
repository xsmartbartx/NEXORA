import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const page = path.join(path.dirname(fileURLToPath(import.meta.url)), "../app/(app)/page.tsx");

// Multi-factor sign-in is switched off in Clerk. Drop this test when it is switched on.
it("the account home page does not offer multi-factor sign-in", () => {
  expect(readFileSync(page, "utf8")).not.toMatch(/\b(mfa|2fa|multi-?factor|two-?factor)\b/i);
});
