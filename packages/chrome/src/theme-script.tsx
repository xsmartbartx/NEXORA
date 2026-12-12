import { DARK_QUERY, THEME_ATTRIBUTE, THEME_COOKIE } from "./theme";

/**
 * The theme, applied before the first paint: a blocking inline script for each app's root layout
 * <head>. It reads the `nx-theme` cookie (no cookie is Light), resolves System with
 * prefers-color-scheme and sets `data-nx-theme="light" | "dark"` on <html>, so a static page never
 * shows the wrong theme first and the server never reads the cookie. It stays for the life of the
 * document: while the choice is System it follows the device when that switches, and a page
 * restored from the back/forward cache takes a choice made meanwhile on another page.
 *
 * Without JavaScript nothing sets the attribute: the page is Light, and the footer's switch, which
 * only shows once the attribute is there, is not shown at all. ES5 on purpose: it runs before
 * anything else and must not fail on an older browser. Its logic mirrors theme.ts (theme.test.ts).
 */
export const themeScript = `(function () {
  var root = document.documentElement, query;
  function apply() {
    var saved = /(?:^|;\\s*)${THEME_COOKIE}=(light|dark|system)(?:;|$)/.exec(document.cookie);
    var choice = saved ? saved[1] : "light";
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

/**
 * Render inside <head> in the root layout, and put `suppressHydrationWarning` on <html>: the
 * attribute the script sets is not in the server HTML, by design (the pages stay static).
 */
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: themeScript }} />;
}
