# ADR-0018: One site, one chrome: product pages on the apex and `@nexora/chrome`

Status: accepted, 2026-12-03. The website is the first adopter; the other apps and the product
repositories follow in their own PRs. The look is approved for now and may change later.

## Context

The NEXORA design language (`docs/design/` on the `design/nexora-design-language` branch: the spec,
`tokens.css`, `theme.css`, the contrast check and a static preview) was approved by the owner, with
the recommended answers in its `questions.md` taken as the decisions. Until now each app copied a
dark-default `@theme` block from `@nexora/ui`, every product had its own header and footer, and two
products (Vigilo, NeuraWall) had no page on onenexora.com at all: `/products/vigilo` and
`/products/neurawall` redirected to their subdomains.

## Decision

The owner's decisions:

1. **Apple-style light look.** Light by default, large tight headlines, big product visuals,
   sections that alternate light, grey, dark and ink, one blue accent. No dashboards in this step.
2. **One site.** Every public product has its page at `onenexora.com/<path>`, where `path` is the
   registry field (Linegist keeps the slug `sentinel` for billing and data, its path is `linegist`).
   `/products/<slug>` redirects there permanently (308). `/products` stays as the All products
   index. Records that are not public (Labs-stage products) keep `/products/<slug>`.
3. **The same top bar and footer everywhere**, on the apex site and, later, on every product.
4. **"Open &lt;product&gt;" opens the app in the same tab**, with a chevron, never an external-link
   arrow or `target="_blank"`.
5. **Dashboards are in scope later**, each app in its own PR.

How it is built:

- **`packages/chrome` (`@nexora/chrome`)** carries the design language in code: `tokens.css`,
  `theme.css` (the Tailwind v4 `@theme inline` mapping, aliases for the `@nexora/ui` variable names
  and Clerk's `--clerk-color-*`), `chrome.css`, and the `GlobalBar`, `GlobalFooter` and `LocalNav`
  components. Only the Products flyout, search, the mobile sheet and the scroll state are client
  components. The contrast check runs in CI through the package's test.
- **The navigation model is built from `@nexora/registry`** (`nav.ts`): products grouped by
  category, public and past alpha only, with tagline, lifecycle badge, the apex path and the app URL.
  `getNavJson()` returns the same model as plain JSON.
- **Vendored chrome for external repos later.** Products outside this monorepo (Vigilo, NeuraWall,
  Linegist, CodeReviewer, Prism, AUREX, OmniFlow, CSPM's Vite app) will not import the registry:
  they get a copy of the tokens, the chrome bundle and the JSON nav model, refreshed when the
  registry changes. Brand name and URLs are configuration (`ChromeConfig`), not constants.

  Built 2026-12-15: `npm run vendor -w @nexora/chrome` writes `packages/chrome/dist/vendor/`. It
  holds `nexora-chrome.js`, which defines `<nexora-bar>` and `<nexora-footer>` (the same React
  components, compiled with React in, rendered in the light DOM), and `nexora-chrome.css` (the
  tokens with their dark remap, the chrome, Inter, and Tailwind's preflight scoped to the chrome,
  with the `@layer` wrappers removed so a page's own unlayered CSS cannot override it). It also
  holds the head scripts `nexora-theme.js` and `nexora-theme-system.js`, and the Inter files. A
  product copies the folder and serves it from its own origin. Its README gives the markup. The nav
  model is built in, so the folder is rebuilt and recopied when the registry changes.

- **Tokens sit behind explicit `data-nx-surface` scopes** (`light`, `grey`, `dark`, `ink`). A section
  is dark because it says so; every token is redeclared per scope so nested content is right.
- **No `prefers-color-scheme` switching.** A dark console is a deliberate per-app setting
  (`data-nx-surface="ink"` on the app root), offered first in AUREX only. (Amended by ADR-0019: the
  visitor may now choose Light, Dark or System; Light stays the default.)
- **Inter Variable is self-hosted** (SIL OFL 1.1, from `@fontsource-variable/inter`): Next apps load
  it with `next/font/local`; plain-CSS products serve the files from their own origin
  (`fonts.css`). No third-party font requests, so strict CSPs pass.

## Consequences

- Only the website moves to `@nexora/chrome` tokens in this step; Console, Account, Docs,
  Developers and Status keep the old `@nexora/ui` tokens until their own PRs.
- Product pages are generated from the registry (capabilities, plans, lifecycle, links), so a new
  public record gets a page, a nav entry, a footer link and a sitemap entry with no page code. The
  registry's path test keeps a product path from colliding with a site route.
- `productHref()` in `@nexora/registry` returns `/<path>` for public products, so the registry
  stays the single source of a product's route. Only the website calls it today.
- Product pages follow the spec §10 template. The bands the registry cannot fill (the hero
  promise, feature bands, how it works, part of the platform, FAQ) come from optional per-product
  copy in `apps/website/src/lib/product-pages.ts` and render only when it exists; without it the
  page falls back to the registry-only layout (product name as the headline). Every line must be
  real and verifiable. **Only Vigilo has copy today** (the approved preview's text, which restates
  its registry record). Linegist, NeuraWall, CSPM, Secure AI Gateway, AUREX, CodeReviewer and
  Prism need copy from their owners before their pages match the preview.
- When a product has no plan records in the registry (Vigilo, NeuraWall), its page has no pricing
  band: the pricing link sits in Resources and the hero's "See pricing" goes to `/pricing#<slug>`.

## Deviations from the spec

- **No bare `/` search shortcut.** Spec §7 asks for `/` as well as Ctrl/⌘+K. A single-character
  shortcut that cannot be turned off or remapped fails WCAG 2.1.4 (Character Key Shortcuts,
  Level A), so the chrome ships Ctrl/⌘+K only (`aria-keyshortcuts="Control+K Meta+K"`).
- **Inline links are underlined** in running text (footer notes and notices, body paragraphs), not
  only on hover, so they are distinguishable without colour (WCAG 1.4.1).
- **Products marks the current section** with `data-current` (weight 500 and the 2px indicator) on
  product pages and `/products`; `aria-current` is not used on the disclosure button.
