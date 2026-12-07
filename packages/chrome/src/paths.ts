/**
 * Which links mark the current section, shared by the server-rendered chrome and its client
 * parts. It imports nothing, so a client bundle that uses it does not pull in the registry.
 */

/** A path on this site ("/pricing"); not another host ("https://…") or a protocol-relative URL. */
export function isSitePath(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//");
}

/**
 * Whether a link whose section path is `match` marks the current section at `pathname`: the
 * page is at `match` or below it, and the link is a path on this site. Apex links are absolute
 * URLs on every other host (docs.onenexora.com), so a page there that shares an apex path (the
 * docs' /products) does not mark that apex section.
 */
export function isCurrentSection(href: string, match: string, pathname: string): boolean {
  if (!match || !isSitePath(href)) return false;
  return pathname === match || pathname.startsWith(`${match}/`);
}
