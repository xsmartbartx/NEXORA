import { DARK_QUERY, THEME_ATTRIBUTE, THEME_COOKIE, type ThemeChoice } from "./theme";

/**
 * The theme, applied before the first paint: a blocking inline script for each app's root layout
 * <head>. It reads the `nx-theme` cookie (no cookie is `fallback`: Light on the sites, System in
 * the signed-in apps), resolves System with
 * prefers-color-scheme and sets `data-nx-theme="light" | "dark"` on <html>, so a static page never
 * shows the wrong theme first and the server never reads the cookie. It stays for the life of the
 * document: while the choice is System it follows the device when that switches, and a page
 * restored from the back/forward cache takes a choice made meanwhile on another page.
 *
 * Without JavaScript nothing sets the attribute: the sites are Light (the signed-in apps follow the
 * device through @nexora/ui's tokens.css), and the switch, which only shows once the attribute is
 * there, is not shown at all. ES5 on purpose: it runs before
 * anything else and must not fail on an older browser. Its logic mirrors theme.ts (theme.test.ts).
 */
export function createThemeScript(fallback: ThemeChoice = "light"): string {
  return `(function () {
  var root = document.documentElement, query;
  function apply() {
    var saved = null;
    try { saved = /(?:^|;\\s*)${THEME_COOKIE}=(light|dark|system)(?:;|$)/.exec(document.cookie); } catch (error) {}
    var choice = saved ? saved[1] : "${fallback}";
    root.setAttribute("${THEME_ATTRIBUTE}", choice === "system" ? (query && query.matches ? "dark" : "light") : choice);
  }
  function reapply() {
    try { apply(); } catch (error) {}
  }
  try {
    query = window.matchMedia("${DARK_QUERY}");
    if (query.addEventListener) query.addEventListener("change", reapply);
    else query.addListener(reapply);
  } catch (error) {}
  try { apply(); } catch (error) { root.setAttribute("${THEME_ATTRIBUTE}", "light"); }
  window.addEventListener("pageshow", function (event) { if (event.persisted) reapply(); });
})();`;
}

/** The sites' script: no saved choice is Light. */
export const themeScript = createThemeScript("light");

/** The signed-in apps' script: no saved choice is System, as before they had a switch. */
export const appThemeScript = createThemeScript("system");

/**
 * Render inside <head> in the root layout, and put `suppressHydrationWarning` on <html>: the
 * attribute the script sets is not in the server HTML, by design (the pages stay static).
 */
export function ThemeScript({ fallback = "light" }: { fallback?: ThemeChoice } = {}) {
  const __html =
    fallback === "light"
      ? themeScript
      : fallback === "system"
        ? appThemeScript
        : createThemeScript(fallback);
  return <script dangerouslySetInnerHTML={{ __html }} />;
}
