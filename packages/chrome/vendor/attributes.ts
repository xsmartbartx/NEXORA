import type { NavLink } from "../src/nav";
import type { ThemeChoice } from "../src/theme";

/** Links from a JSON attribute: entries with a string label and href, anything else dropped. */
export function parseLinks(value: string | null): NavLink[] {
  try {
    const parsed: unknown = JSON.parse(value ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (link): link is NavLink =>
        typeof link === "object" &&
        link !== null &&
        typeof (link as NavLink).label === "string" &&
        typeof (link as NavLink).href === "string",
    );
  } catch {
    return [];
  }
}

/** The page's theme fallback from `theme-fallback`: light unless it says dark or system. */
export function parseFallback(value: string | null): ThemeChoice {
  return value === "dark" || value === "system" ? value : "light";
}
