/**
 * `usePathname` outside Next: the page's own path. Product sites load a new document per page,
 * so it never changes under a mounted bar.
 */
export function usePathname(): string {
  return typeof location === "undefined" ? "/" : location.pathname;
}
