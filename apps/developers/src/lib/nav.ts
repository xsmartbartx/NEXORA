import type { NavLink, SearchEntry } from "@nexora/chrome";
import { docsPrimaryPaths, docsSections, type DocsPath } from "@nexora/chrome/docs-nav";
import { chromeConfig } from "./chrome-config";

/**
 * A docs section on the docs host. The sections, their labels and their order are the docs' own
 * (@nexora/chrome/docs-nav, the list the docs build their nav from): this site is one page, and
 * the docs are where it sends developers.
 */
function onDocsHost({ label, path }: { label: string; path: string }): NavLink {
  return { label, href: `${chromeConfig.docsUrl}${path}` };
}

/** The link to the docs section at `path`, under the docs' own label. */
export function docsLink(path: DocsPath): NavLink {
  const section = docsSections.find((item) => item.path === path);
  if (!section) throw new Error(`No docs section at ${path}`);
  return onDocsHost(section);
}

/**
 * The local nav's links: the five entry points the docs' own local nav shows, in its order. They
 * are on the docs host, so none has a `match` path and none reads as current here.
 */
export const developersNav: NavLink[] = docsSections
  .filter((section) => docsPrimaryPaths.has(section.path))
  .map(onDocsHost);

/** Every docs section in the bar's search, listed before the platform's entries (spec §7). */
export const developersSearch: SearchEntry[] = docsSections.map(onDocsHost).map((item) => ({
  group: "Docs",
  title: item.label,
  detail: item.href.replace(/^https?:\/\//, ""),
  href: item.href,
}));
