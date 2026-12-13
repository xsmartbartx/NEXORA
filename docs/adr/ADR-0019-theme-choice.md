# ADR-0019: A theme choice: Light, Dark and System

Status: accepted, 2026-12-12; extended to the signed-in apps by ADR-0020. Amends ADR-0018's "No `prefers-color-scheme` switching" for the sites
on `@nexora/chrome` (onenexora.com, docs.onenexora.com, developers.onenexora.com).

## Context

ADR-0018 and the design language (`docs/design/README.md` on the `design/nexora-design-language`
branch, §2 and the do/don't table) made the look light, with sections that opt into a grey, dark or
ink surface (`data-nx-surface`), and ruled out switching on the visitor's OS theme: "There is no
`prefers-color-scheme` switching", and "Switch themes with `prefers-color-scheme`" is a don't.

The owner has now asked for a theme option. The pages are statically prerendered on three hosts
that share one chrome, and the approved light design must not change for anyone who never chooses.

## Decision

1. **Three options: Light, Dark and System.** With no saved choice the site is Light, the approved
   design, unchanged to the pixel. System follows the device's `prefers-color-scheme` and switches
   live when the device does; Light and Dark ignore the device.
2. **The control is in the footer**, in `GlobalFooter`'s bottom row on every page of the three sites,
   before the status pill (as Apple Developer and Microsoft Learn place theirs); the top bar stays as
   it is. It is the spec's segmented control at footer size with visible labels "Light", "Dark",
   "System": three native radio inputs in a `fieldset` whose legend, "Theme", is visually hidden, so
   arrow keys, screen readers and forced colours work as for any radio group (in forced colours the
   radios themselves show). Options are 24px tall (WCAG 2.5.8), the checked one is a raised pill
   with a `--nx-control-border` outline (3.14:1 or more against the track) and a visible focus ring.
   It is a client island (`ThemeSwitch`) inside the server-rendered footer.

   Amended 2026-12-13 at the owner's request: the top bar carries the switch too, so it can be
   found without scrolling. From 640px it sits between search and "Sign in" as a compact form of
   the same control (`ThemeSwitch icons`): a sun, a moon and a monitor in 28px options, each with a
   tooltip and a visually hidden label. Below 640px the bar has room only for search and the menu,
   so the switch is at the foot of the menu sheet instead. Both switches share one store, so a
   choice in one moves the other; `GlobalBar` and `GlobalFooter` take the page's fallback
   (`themeFallback`), System on Account's sign-in pages (ADR-0020).

3. **The choice is a cookie**, `nx-theme=light|dark|system`: `Path=/`, `Max-Age` one year,
   `SameSite=Lax`, `Secure` on https. On the apex host or any subdomain of it the cookie has
   `Domain=<apex host>`, so one choice holds on onenexora.com, docs., developers. and every NEXORA
   host that adopts the chrome later; anywhere else (localhost, an IP address, a preview host) it is
   host-only. The apex host is configuration, `ChromeConfig.apexHost`, which `createChromeConfig`
   reads from `NEXT_PUBLIC_WEBSITE_URL`; no component names a domain. A cookie rather than
   `localStorage`, which is per origin and would not reach the other hosts. It is set only when the
   visitor picks an option and holds nothing but the choice.
4. **No flash of the wrong theme.** `@nexora/chrome` exports `ThemeScript` (and the `themeScript`
   string for apps that are not React), a blocking inline script that each root layout renders in
   `<head>`. It reads the cookie, resolves System with `matchMedia`, and sets
   `data-nx-theme="light" | "dark"` on `<html>` before the first paint; it stays for the life of the
   document to follow the device while the choice is System, and re-reads the cookie when a page
   comes back from the back/forward cache. Pages stay static: nothing reads `cookies()` or
   `headers()` for this. `<html>` carries `suppressHydrationWarning` for the one attribute the
   script adds. Without JavaScript the page is Light and the switch is not shown at all (it appears
   only once the attribute is set), so there is never a control that cannot work.
5. **Dark is a remap of the surface scopes, not a second palette.** Under `data-nx-theme="dark"`,
   `tokens.css` adds selectors to the existing, contrast-checked sets: the page and every light scope
   take the dark set, grey takes ink, dark and ink stay as they are. The flyout, search, mobile sheet
   and Sections menu carry `data-nx-surface="light"`, so they remap with the page. `color-scheme`
   becomes dark with the set (scrollbars, form controls), and the deeper dark shadows with their
   faint white hairline follow. No colour value is new. The top bar keeps its translucent dark
   variant. Tailwind's `dark:` variant follows the chosen theme, never `prefers-color-scheme` alone.
6. **Edges that the remap would lose get hairlines** (`--nx-hairline` of the scope): between a dark
   band and a light one and between an ink band and a grey one (each pair becomes one colour), above
   the footer (ink against the dark page is 1.11:1), and inside the ink code panel's edge. Bands that
   already join in the light theme stay joined.
7. **Contrast is computed for the dark theme too.** `scripts/contrast.mjs` reads the mapping from
   `tokens.css` and checks every pair in the page and each themed scope, the bar over every backdrop
   that theme can put under it, the tooltip and the code panel's syntax colours, plus the switch's
   own pairs in every scope: 1112 pairs, all passing (lowest text 4.54:1, lowest UI 3.08:1, as
   before).

## Consequences

- The surfaces stay explicit: a section is still light, grey, dark or ink because it says so. The
  visitor's choice changes what those names resolve to; the CSS never reads `prefers-color-scheme`
  (only the head script does, for System). The spec on the design branch should say so when it is
  next edited: the don't becomes "switch on `prefers-color-scheme` without the visitor's choice".
- A new surface scope or colour token must join the dark selector lists in `tokens.css`, or it
  stays light inside the dark theme. The contrast check fails when the page is not remapped.
- In the dark theme the alternation light / grey reads as dark / ink. A dark band among light ones
  and an ink band beside a grey one are set off by a hairline instead of a change of tone, which is
  quieter than in the light theme.
- Status, Console and Account inherit the switch, the script and the remap when they move to the
  chrome; the product repositories get them with the vendored chrome (the `themeScript` string and
  the CSS), each in its own change.
- The privacy page's Cookies section lists only the authentication and session cookies. The
  `nx-theme` preference cookie should be added there; the legal pages are drafts awaiting review, so
  that wording is left to the owner.
