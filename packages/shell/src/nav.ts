import type { NavIconName } from "./nav-icons";

export interface ShellNavItem {
  label: string;
  href: string;
  /** Shown before the label in the sidebar layout. */
  icon?: NavIconName;
  /** Sidebar heading the item sits under. Items without one come first, with no heading. */
  group?: string;
}

/**
 * The one nav item the visitor is on: its own path or a path below it, the longest match winning,
 * so "/admin/control-center" marks Control Center and not Admin as well.
 */
export function currentHref(pathname: string, items: readonly ShellNavItem[]): string | null {
  let best: string | null = null;
  for (const { href } of items) {
    const matches = pathname === href || pathname.startsWith(`${href}/`);
    if (matches && (best === null || href.length > best.length)) best = href;
  }
  return best;
}

/** Items by sidebar heading, both in the order they were given. */
export function groupNavItems(
  items: readonly ShellNavItem[],
): { group: string | null; items: ShellNavItem[] }[] {
  const groups = new Map<string | null, ShellNavItem[]>();
  for (const item of items) {
    const key = item.group ?? null;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups].map(([group, grouped]) => ({ group, items: grouped }));
}
