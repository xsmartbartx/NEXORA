# ADR-0020: The theme choice in the signed-in apps

Status: accepted, 2026-12-13. Extends ADR-0019 to the apps on `@nexora/shell` and `@nexora/ui`
(Account, CSPM, Sentinel, Gateway) and to the API app's pages. Console moved to the chrome's
tokens and footer switch in its own change (#201) and follows ADR-0019 as the sites do.

## Context

ADR-0019 gave the sites on `@nexora/chrome` a Light / Dark / System switch, saved in the shared
`nx-theme` cookie. The signed-in apps were left out: their tokens (`@nexora/ui/tokens.css`) are dark
by default and switch to light only on `prefers-color-scheme: light`, with no way for the visitor to
choose, and a choice made on onenexora.com did not reach them.

## Decision

1. **The same cookie, the same script.** Each app's root layout renders
   `<ThemeScript fallback="system" />` from `@nexora/chrome/theme-script` in `<head>` and puts `suppressHydrationWarning` on `<html>`. It is
   the ADR-0019 head script built with `createThemeScript("system")` (`appThemeScript`): it sets `data-nx-theme` before
   the first paint and follows the device live while the choice is System.
2. **No saved choice is System here, Light on the sites.** The apps followed the device before they
   had a switch, so nothing changes for anyone who never chooses. `readThemeChoice` takes the
   fallback as a parameter; the sites keep `"light"`.
3. **The switch is in the shell's header** (`ThemeToggle`) in every app, Console included
   (amended 2026-12-15: Console's switch was in its footer, at the very bottom of long pages, and
   moved up; `AppShell`'s `themeFallback` tells the toggle Console's Light fallback). (The sites show
   one in the top bar and one in the footer since the ADR-0019 amendment; Account's sign-in pages
   use the site bar and footer.) It sits between the environment badge and the
   organisation switcher: three icon radios (sun, moon, monitor) in a fieldset whose legend,
   "Theme", is visually hidden, each with a visible title and a screen-reader label. It shares its
   state and cookie code with the footer switch through `useThemeChoice`
   (`@nexora/chrome/use-theme-choice`), so they cannot drift. The apex host for the cookie's
   Domain comes from `NEXT_PUBLIC_WEBSITE_URL`, as in the chrome.
4. **`@nexora/ui/tokens.css` keys the light palette on the attribute**, `:root[data-nx-theme="light"]`,
   and no longer reads `prefers-color-scheme` itself: the head script resolves System, as on the
   sites. One block, so the palette is written once. Without JavaScript there is no attribute and
   the apps stay on the dark default; they need JavaScript to run at all (Clerk, the client shell).
   No colour value is new; Clerk's components follow through the `--clerk-color-*` variables as
   they already did.
5. **The header's full nav shows from `xl` (1280px)**; below that the existing scrolling second row
   is used, so the added switch never pushes the account menu off the screen. (Amended 2026-12-21: Console has
   eleven pages, so it uses `AppShell`'s `layout="sidebar"`: the nav runs down the left side from
   `lg` (1024px) and sits behind a menu button below it. The other apps keep the header nav.)

## Consequences

- One choice holds everywhere on the apex domain: picking Dark on onenexora.com makes Console dark,
  and picking Light in Console makes the site light.
- A visitor who never chooses sees the sites Light and the apps following the device, as before.
- The privacy page's Cookies section should list `nx-theme` (left to the owner, as in ADR-0019).
