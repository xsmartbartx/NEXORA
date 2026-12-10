import type { NavLink, SearchEntry } from "@nexora/chrome";
import { chromeConfig } from "./chrome-config";

function docs(label: string, path: string): NavLink {
  return { label, href: `${chromeConfig.docsUrl}${path}` };
}

/**
 * The docs' sections, in the docs' own order (apps/docs/src/lib/nav.ts), on the docs host: this
 * site is one page, and these are where it sends developers.
 */
export const docsSections = {
  quickstart: docs("Quickstart", "/quickstart"),
  concepts: docs("Concepts", "/concepts"),
  products: docs("Products", "/products"),
  apiReference: docs("API Reference", "/api-reference"),
  limits: docs("Limits", "/limits"),
  sdks: docs("SDKs & CLI", "/sdks"),
  security: docs("Security", "/security"),
  operations: docs("Operations", "/operations"),
  changelog: docs("Changelog", "/changelog"),
};

/**
 * The local nav's links: the five entry points the docs' own local nav shows, in its order. They
 * are on the docs host, so none has a `match` path and none reads as current here.
 */
export const developersNav: NavLink[] = [
  docsSections.quickstart,
  docsSections.concepts,
  docsSections.apiReference,
  docsSections.sdks,
  docsSections.changelog,
];

/** Every docs section in the bar's search, listed before the platform's entries (spec §7). */
export const developersSearch: SearchEntry[] = Object.values(docsSections).map((item) => ({
  group: "Docs",
  title: item.label,
  detail: item.href.replace(/^https?:\/\//, ""),
  href: item.href,
}));
