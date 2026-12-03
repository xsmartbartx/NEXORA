# ADR-0017: One site, one chrome: product pages on the apex and `@nexora/chrome`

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
- **Tokens sit behind explicit `data-nx-surface` scopes** (`light`, `grey`, `dark`, `ink`). A section
  is dark because it says so; every token is redeclared per scope so nested content is right.
- **No `prefers-color-scheme` switching.** A dark console is a deliberate per-app setting
  (`data-nx-surface="ink"` on the app root), offered first in AUREX only.
- **Inter Variable is self-hosted** (SIL OFL 1.1, from `@fontsource-variable/inter`): Next apps load
  it with `next/font/local`; plain-CSS products serve the files from their own origin
  (`fonts.css`). No third-party font requests, so strict CSPs pass.

## Consequences

- Only the website moves to `@nexora/chrome` tokens in this step; Console, Account, Docs,
  Developers and Status keep the old `@nexora/ui` tokens until their own PRs.
- Product pages are generated from the registry (capabilities, plans, lifecycle, links), so a new
  public record gets a page, a nav entry, a footer link and a sitemap entry with no page code. The
  registry's path test keeps a product path from colliding with a site route.
- Copy on product pages is limited to what the registry says. Per-product headlines, feature
  visuals and FAQs from the preview need registry fields (or reviewed per-product content) first.
