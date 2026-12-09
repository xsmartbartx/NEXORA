import type { NavLink, SearchEntry } from "@nexora/chrome";

function section(label: string, href: string): NavLink {
  // `match` marks the link as current on its page in the local nav, as the top bar does.
  return { label, href, match: href };
}

/**
 * §8.6: "Quickstart → Concepts → Guides → Reference → Limits → Changelog",
 * applied at the platform level. "Products" is per-product docs (T-8),
 * added once a product has something real to document — Linegist and CSPM
 * as of Phase 4. A registry-driven `ProductDocSection` nav (§5.2) is future
 * work once there are enough product doc pages to need one generated
 * rather than hand-listed here.
 *
 * Every section: the sidebar from 1024px up and the local nav's "Sections"
 * menu below it.
 */
export const docsNav: NavLink[] = [
  section("Quickstart", "/quickstart"),
  section("Concepts", "/concepts"),
  section("Products", "/products"),
  section("API Reference", "/api-reference"),
  section("Limits", "/limits"),
  section("SDKs & CLI", "/sdks"),
  section("Security", "/security"),
  section("Operations", "/operations"),
  section("Changelog", "/changelog"),
];

/** The local nav's links from 1024px up: at most five, so they fit beside the name and pill. */
const primary = new Set(["/quickstart", "/concepts", "/api-reference", "/sdks", "/changelog"]);
export const docsPrimaryNav: NavLink[] = docsNav.filter((item) => primary.has(item.href));

/** Every section in the bar's search, listed before the platform's entries (spec §7). */
export const docsSearch: SearchEntry[] = docsNav.map((item) => ({
  group: "Docs",
  title: item.label,
  detail: item.href,
  href: item.href,
}));
