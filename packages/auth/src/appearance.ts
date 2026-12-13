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
export const clerkAppearance: ClerkAppearanceTheme = {
  variables: {
    borderRadius: "0.5rem",
  },
  elements: {
    card: "shadow-none border border-border",
  },
};
