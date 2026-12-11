/**
 * The docs' sections (docs.onenexora.com), in the docs' own order. The docs build their sidebar,
 * local nav and search from this list, and developers.onenexora.com its links into the docs, so
 * a section added or renamed here reaches both. Paths are on the docs host. It imports nothing,
 * so the docs' client sidebar that uses it does not pull in the registry.
 *
 * §8.6: "Quickstart → Concepts → Guides → Reference → Limits → Changelog",
 * applied at the platform level. "Products" is per-product docs (T-8),
 * added once a product has something real to document — Linegist and CSPM
 * as of Phase 4. A registry-driven `ProductDocSection` nav (§5.2) is future
 * work once there are enough product doc pages to need one generated
 * rather than hand-listed here.
 */
export const docsSections = [
  { label: "Quickstart", path: "/quickstart" },
  { label: "Concepts", path: "/concepts" },
  { label: "Products", path: "/products" },
  { label: "API Reference", path: "/api-reference" },
  { label: "Limits", path: "/limits" },
  { label: "SDKs & CLI", path: "/sdks" },
  { label: "Security", path: "/security" },
  { label: "Operations", path: "/operations" },
  { label: "Changelog", path: "/changelog" },
] as const;

/** A docs section's path on the docs host ("/quickstart"). */
export type DocsPath = (typeof docsSections)[number]["path"];

const primary: DocsPath[] = ["/quickstart", "/concepts", "/api-reference", "/sdks", "/changelog"];

/**
 * The sections a local nav shows as links from 1024px up, on the docs and on developers: at most
 * five, so they fit beside the name and the pill.
 */
export const docsPrimaryPaths: ReadonlySet<string> = new Set(primary);
