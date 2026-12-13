import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getPublicProducts } from "@nexora/registry";
import { describe, expect, it } from "vitest";
import { BACKUP_URL, certificateHosts, ENDPOINTS } from "./endpoints";

/** The URLs `.github/workflows/uptime.yml` probes every 15 minutes. */
function uptimeUrls(): string[] {
  const path = fileURLToPath(new URL("../../../../.github/workflows/uptime.yml", import.meta.url));
  return [...readFileSync(path, "utf8").matchAll(/^\s+(https:\/\/\S+)\s*$/gm)].map((m) => m[1]!);
}

describe("Control Center endpoints", () => {
  it("are https URLs with unique names and URLs", () => {
    expect(new Set(ENDPOINTS.map((e) => e.name)).size).toBe(ENDPOINTS.length);
    expect(new Set(ENDPOINTS.map((e) => e.url)).size).toBe(ENDPOINTS.length);
    for (const endpoint of ENDPOINTS) expect(new URL(endpoint.url).protocol).toBe("https:");
  });

  it("are all probed by the uptime workflow too (keep the three in step)", () => {
    const probed = new Set(uptimeUrls());
    expect(probed.size).toBeGreaterThan(0);
    const missing = [...ENDPOINTS.map((e) => e.url), BACKUP_URL].filter((url) => !probed.has(url));
    expect(missing).toEqual([]);
  });

  it("cover every health source the registry declares, as the status page does", () => {
    const urls = new Set(ENDPOINTS.map((e) => e.url));
    const probed = new Set(uptimeUrls());
    for (const product of getPublicProducts()) {
      if (!product.health_source) continue;
      if (!["beta", "production"].includes(product.lifecycle)) continue;
      expect(urls, product.slug).toContain(product.health_source);
      expect(probed, product.slug).toContain(product.health_source);
    }
  });

  it("check certificates for every endpoint host plus Grafana, sorted and unique", () => {
    const hosts = certificateHosts();
    expect(hosts).toEqual([...new Set(hosts)].sort());
    expect(hosts).toContain("monitoring.onenexora.com");
    for (const endpoint of ENDPOINTS) expect(hosts).toContain(new URL(endpoint.url).hostname);
  });
});
