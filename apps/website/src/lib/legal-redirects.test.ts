import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

const appDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../app");

describe("short legal addresses", () => {
  it.each([
    ["/privacy", "/legal/privacy"],
    ["/terms", "/legal/terms"],
    ["/security", "/legal/security"],
  ])("%s redirects temporarily to %s, which is a page", async (source, destination) => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    expect(redirects.filter((redirect) => redirect.source === source)).toEqual([
      { source, destination, permanent: false },
    ]);
    expect(existsSync(path.join(appDir, destination, "page.tsx"))).toBe(true);
  });
});
