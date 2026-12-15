import type { ClerkAppearanceTheme } from "@clerk/shared/types";

/**
 * Makes `<SignIn />`, `<UserProfile />`, `<OrganizationProfile />` etc. read
 * as NEXORA rather than default Clerk.
 *
 * The colours and the font are not set here: the design tokens set Clerk's
 * native `--clerk-color-*` variables (packages/ui/src/tokens.css, and
 * @nexora/chrome's theme.css, which also sets `--clerk-font-family` to Inter),
 * so the components follow the page's palette, theme and font
 * (https://clerk.com/docs/guides/customizing-clerk/appearance-prop/variables).
 * Setting them in `variables` as well would override those; where no
 * `--clerk-font-family` is set, Clerk inherits the page's font.
 *
 * `Appearance` was renamed `ClerkAppearanceTheme` in Core 3, moving from
 * the now-deprecated `@clerk/types` to `@clerk/shared/types`.
 */
const fieldEdge = "0 0 0 1px hsl(var(--nx-control-border, var(--input)))";
const fieldEdgeHover = "0 0 0 1px hsl(var(--nx-fg-muted, var(--muted-foreground)))";
const fieldFocus =
  "0 0 0 1px hsl(var(--nx-focus, var(--ring))), 0 0 0 4px hsl(var(--nx-focus, var(--ring)) / 0.25)";

/**
 * Clerk's own edge rules are `.cl-internal-x[data-variant="default"]` and its states, more
 * specific than the single class an `elements` entry gets, so these double the class (`&&`) and
 * name the attribute as well.
 */
const visibleEdge = {
  "&&, &&[data-variant]": { boxShadow: fieldEdge },
  "&&:hover, &&[data-variant]:hover": { boxShadow: fieldEdgeHover },
  "&&:focus-visible, &&[data-variant]:focus-visible, &&[data-variant]:focus-within, &&:focus": {
    boxShadow: fieldFocus,
  },
};

export const clerkAppearance: ClerkAppearanceTheme = {
  variables: {
    borderRadius: "0.5rem",
  },
  elements: {
    card: "shadow-none border border-border",
    // Clerk draws field and social-button edges from the border colour at about 11% alpha, which
    // leaves the email field without a visible edge on either theme (WCAG 1.4.11 wants 3:1).
    // These use the control border the tokens define for exactly that, and the focus colour;
    // the fallbacks are @nexora/ui's names, for the apps not yet on @nexora/chrome's tokens.
    formFieldInput: visibleEdge,
    socialButtonsBlockButton: visibleEdge,
  },
};
