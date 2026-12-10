import type { NavLink, SearchEntry } from "@nexora/chrome";
import { docsPrimaryPaths, docsSections } from "@nexora/chrome/docs-nav";

function section(label: string, href: string): NavLink {
  // `match` marks the link as current on its page in the local nav, as the top bar does.
  return { label, href, match: href };
}

/**
 * Every section, from the list in @nexora/chrome/docs-nav that developers.onenexora.com links
 * into as well: the sidebar from 1024px up and the local nav's "Sections" menu below it.
 */
export const docsNav: NavLink[] = docsSections.map(({ label, path }) => section(label, path));

/** The local nav's links from 1024px up: at most five, so they fit beside the name and pill. */
export const docsPrimaryNav: NavLink[] = docsNav.filter((item) => docsPrimaryPaths.has(item.href));

/** Every section in the bar's search, listed before the platform's entries (spec §7). */
export const docsSearch: SearchEntry[] = docsNav.map((item) => ({
  group: "Docs",
  title: item.label,
  detail: item.href,
  href: item.href,
}));
