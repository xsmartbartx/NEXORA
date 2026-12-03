# NEXORA design language

The one visual system for onenexora.com, the NEXORA apps (account, console, docs, developers,
status) and every product (Vigilo, NeuraWall, Linegist, OmniFlow, CodeReviewer, Secure AI Gateway,
AUREX, Prism, CSPM): the marketing pages and the dense dashboards inside each app.

Light by default, generous white space, very large tight headlines, big product visuals, sections
that alternate light and dark, and a thin translucent top bar. It is an original system: no
third-party logos, icons, imagery, copy, trade dress or font files. The calibration starts from the
judged "NEXORA Daylight" proposal, folds in the systems-first idea (one token set and one shell
for marketing and dense apps) and the brand-forward idea (per-product colour only in
illustrations), and corrects every value that failed a computed contrast check.

| File                             | What it is                                                                                     |
| -------------------------------- | ---------------------------------------------------------------------------------------------- |
| [`tokens.css`](tokens.css)       | Every token as a `--nx-*` custom property; colours as HSL triplets; four surface scopes        |
| [`theme.css`](theme.css)         | Tailwind v4 `@theme inline` mapping, aliases for the `@nexora/ui` names, Clerk variables, base |
| [`contrast.mjs`](contrast.mjs)   | Reads `tokens.css`, computes the WCAG ratio of every pair below, writes `contrast.json`        |
| [`contrast.json`](contrast.json) | The last run: 481 pairs, all pass                                                              |
| [`questions.md`](questions.md)   | Taste-level decisions left to the owner, each with a recommendation                            |

Brand name, wordmark and apex URL are **configuration**, not constants: the name is not legally
cleared. Every component in this spec reads them from the shell config (see
[Top bar: embedding](#embedding-on-product-subdomains)); nothing hard-codes "NEXORA" or
`onenexora.com`.

---

## 1. Principles

1. **Content is the colour.** Pages are white and near-white; the product visual carries the
   colour. Chrome stays neutral and quiet.
2. **One accent.** A single blue (`--nx-accent`) means "you can act here": links, primary
   buttons, focus, selection. Products are told apart by name, visuals and one decorative art
   hue, never by link or button colour.
3. **Big, then dense.** Marketing pages speak in very large, tightly tracked headlines with one
   idea per section. Apps are calm and dense: 14px body, 13px tables, 12px floor, tabular
   numerals. Same tokens, two scales.
4. **Explicit surfaces.** A section is light, grey, dark or ink because it says so
   (`data-nx-surface`), never because of the visitor's OS theme. Every token is redeclared per
   scope, so nested content is always right.
5. **Computed accessibility.** Every text and UI pair is measured, not eyeballed. WCAG 2.2 AA is
   the floor: body text 4.5:1, large text and UI 3:1, a visible focus everywhere.
6. **Motion explains, never decorates.** Short, eased, interruptible; every motion has a
   reduced-motion version that keeps meaning without movement.
7. **One shell everywhere.** The same top bar and footer on onenexora.com and every subdomain,
   shipped as self-hosted files that pass strict CSPs.

---

## 2. Surfaces

Four scopes. The page (`:root`) is light; a section opts into another scope with an attribute.

```html
<section data-nx-surface="dark">…</section>
```

| Scope   | Background | Use                                                                                 |
| ------- | ---------- | ----------------------------------------------------------------------------------- |
| `light` | `#ffffff`  | Default page, hero, most marketing sections, app content                            |
| `grey`  | `#f5f6f8`  | Alternating marketing bands, footer, app canvas behind white cards, side nav        |
| `dark`  | `#0b0b0e`  | Feature sections with immersive product visuals; at most one in three sections      |
| `ink`   | `#17181c`  | Softer dark: security and developer sections, code panels, terminals (AUREX option) |

Rules

- `[data-nx-surface]` paints its own background and text colour, so a section never inherits the
  wrong one. `data-nx-surface="light"` inside a dark section switches back.
- That paint rule lives in `@layer base`, so a utility or app rule on the same element wins (the
  translucent dark top bar, a code panel with its own fill). Never move it out of the layer:
  unlayered CSS beats every Tailwind utility.
- There is no `prefers-color-scheme` switching. A dark theme for consoles is a deliberate,
  per-app choice (see [questions.md](questions.md)), done by putting `data-nx-surface="ink"` on
  the app root.
- Alternate sections: light → grey or dark → light. Never two dark sections in a row, never three
  sections of the same scope in a row on marketing pages.
- Colour tokens never reference other tokens with `var()`; aliases (in `theme.css`) are
  redeclared on `:root, [data-nx-surface]` for the same reason: custom properties resolve where
  they are declared.

---

## 3. Colour

Values are HSL triplets in `tokens.css` (`--nx-fg: 240 7.9% 12.4%`), used as `hsl(var(--nx-fg))`
or with opacity `hsl(var(--nx-fg) / 0.5)`. Hex below is the exact rendered value.

| Token                       | light     | grey      | dark      | ink       | Use                                                                           |
| --------------------------- | --------- | --------- | --------- | --------- | ----------------------------------------------------------------------------- |
| `--nx-bg`                   | `#ffffff` | `#f5f6f8` | `#0b0b0e` | `#17181c` | Section and page background                                                   |
| `--nx-bg-subtle`            | `#f5f6f8` | `#eceef2` | `#141519` | `#1d1e23` | Wells: code blocks, table headers, sidebar, input groups                      |
| `--nx-bg-raised`            | `#ffffff` | `#ffffff` | `#17181c` | `#24252a` | Cards, menus, popovers, dialogs, inputs                                       |
| `--nx-bg-hover`             | `#eceef2` | `#e6e8ed` | `#24252a` | `#2a2c32` | Hovered rows, menu items, ghost buttons                                       |
| `--nx-bg-selected`          | `#e8eefb` | `#e3e9f8` | `#16233d` | `#1a2944` | Selected rows and nav items (paired with an accent indicator)                 |
| `--nx-fill-secondary`       | `#eceef2` | `#e6e8ed` | `#24252a` | `#2e3036` | Secondary button fill                                                         |
| `--nx-fill-secondary-hover` | `#e2e5ea` | `#dcdfe5` | `#2e3036` | `#383a41` | Secondary button hover                                                        |
| `--nx-fg`                   | `#1d1d22` | `#1d1d22` | `#f2f3f5` | `#f2f3f5` | Body text, headings, icons                                                    |
| `--nx-fg-muted`             | `#66686f` | `#606269` | `#a3a6ae` | `#a8abb3` | Secondary text, captions, placeholders, column headers (never in the top bar) |
| `--nx-fg-disabled`          | `#a5a8af` | `#a2a5ac` | `#5c5f66` | `#62656c` | Disabled labels only (exempt)                                                 |
| `--nx-hairline`             | `#dfe1e6` | `#d9dce2` | `#2c2d33` | `#34363c` | Decorative dividers and card edges, never a control's only boundary           |
| `--nx-control-border`       | `#82868f` | `#7e828b` | `#6e727b` | `#7a7e87` | Input, select, checkbox and radio boundaries                                  |
| `--nx-accent`               | `#0a5bd8` | `#0a5bd8` | `#2a6ff0` | `#2a6ff0` | Primary button fill, checked controls, active indicators                      |
| `--nx-accent-hover`         | `#0052c7` | `#0052c7` | `#1f62de` | `#1f62de` | Primary button hover                                                          |
| `--nx-accent-tint`          | `#e8eefb` | `#e8eefb` | `#16233d` | `#16233d` | Text selection, accent-tinted info badge                                      |
| `--nx-link`                 | `#0a5bd8` | `#0a5bd8` | `#5b9bff` | `#5b9bff` | Links and tertiary buttons                                                    |
| `--nx-link-hover`           | `#0052c7` | `#0052c7` | `#85b4ff` | `#85b4ff` | Hovered links                                                                 |
| `--nx-focus`                | `#0a5bd8` | `#0a5bd8` | `#5b9bff` | `#5b9bff` | Focus outline                                                                 |
| `--nx-accent-fg`            | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` | Label on accent fill                                                          |
| `--nx-danger-fill-fg`       | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` | Label on destructive fill                                                     |
| `--nx-success`              | `#137237` | `#137237` | `#34c26a` | `#34c26a` | Success text and icons                                                        |
| `--nx-success-tint`         | `#e6f3eb` | `#e6f3eb` | `#0f2a1a` | `#0f2a1a` | Success badge and banner fill                                                 |
| `--nx-warning`              | `#9a5600` | `#9a5600` | `#f0a83a` | `#f0a83a` | Warning text and icons                                                        |
| `--nx-warning-tint`         | `#fbf0e1` | `#fbf0e1` | `#2e2210` | `#2e2210` | Warning badge and banner fill                                                 |
| `--nx-danger`               | `#c8241f` | `#c8241f` | `#ff6b63` | `#ff6b63` | Error text, invalid input border                                              |
| `--nx-danger-tint`          | `#fcebea` | `#fcebea` | `#351614` | `#351614` | Error badge and banner fill                                                   |
| `--nx-danger-fill`          | `#c8241f` | `#c8241f` | `#d92a24` | `#d92a24` | Destructive button fill                                                       |
| `--nx-danger-fill-hover`    | `#a81d19` | `#a81d19` | `#c8241f` | `#c8241f` | Destructive button hover                                                      |
| `--nx-danger-on`            | `#ffffff` | `#ffffff` | `#0b0b0e` | `#0b0b0e` | Text on a --nx-danger fill (legacy)                                           |
| `--nx-sev-critical`         | `#b3122b` | `#b3122b` | `#ff6b81` | `#ff6b81` | Critical finding label/icon                                                   |
| `--nx-sev-critical-tint`    | `#fbe8eb` | `#fbe8eb` | `#3a1219` | `#3a1219` | Critical badge fill                                                           |
| `--nx-sev-high`             | `#b93d0b` | `#b93d0b` | `#ff8a4c` | `#ff8a4c` | High                                                                          |
| `--nx-sev-high-tint`        | `#fdeee6` | `#fdeee6` | `#36190c` | `#36190c` | High badge fill                                                               |
| `--nx-sev-medium`           | `#9a5600` | `#9a5600` | `#f0a83a` | `#f0a83a` | Medium                                                                        |
| `--nx-sev-medium-tint`      | `#fbf0e1` | `#fbf0e1` | `#2e2210` | `#2e2210` | Medium badge fill                                                             |
| `--nx-sev-low`              | `#0a5bd8` | `#0a5bd8` | `#5b9bff` | `#5b9bff` | Low                                                                           |
| `--nx-sev-low-tint`         | `#e8eefb` | `#e8eefb` | `#16233d` | `#16233d` | Low badge fill                                                                |
| `--nx-sev-info`             | `#66686f` | `#606269` | `#a3a6ae` | `#a8abb3` | Info                                                                          |
| `--nx-sev-info-tint`        | `#eff0f2` | `#eceef2` | `#24252a` | `#2e3036` | Info badge fill                                                               |
| `--nx-chart-1`              | `#0a5bd8` | `#0a5bd8` | `#5b9bff` | `#5b9bff` | Series 1                                                                      |
| `--nx-chart-2`              | `#0f8a7a` | `#0f8a7a` | `#2fc4ae` | `#2fc4ae` | Series 2                                                                      |
| `--nx-chart-3`              | `#b93d0b` | `#b93d0b` | `#ff8a4c` | `#ff8a4c` | Series 3                                                                      |
| `--nx-chart-4`              | `#7a4fd6` | `#7a4fd6` | `#a68aff` | `#a68aff` | Series 4                                                                      |
| `--nx-chart-5`              | `#b0236a` | `#b0236a` | `#f26aa9` | `#f26aa9` | Series 5                                                                      |
| `--nx-chart-6`              | `#8a6d00` | `#8a6d00` | `#d6b43c` | `#d6b43c` | Series 6                                                                      |
| `--nx-topbar-bg`            | `#ffffff` | `#ffffff` | `#17181c` | `#17181c` | Top bar fill, at --nx-topbar-alpha                                            |
| `--nx-scrim`                | `#0b0b0e` | `#0b0b0e` | `#000000` | `#000000` | Dialog backdrop, at --nx-scrim-alpha                                          |

Surface-independent

| Token                                   | Value                 | Use                                                              |
| --------------------------------------- | --------------------- | ---------------------------------------------------------------- |
| `--nx-tooltip-bg` / `--nx-tooltip-fg`   | `#2c2d33` / `#f2f3f5` | Tooltips on every surface (12.36:1); 1px hairline on dark scopes |
| `--nx-topbar-alpha`, `--nx-topbar-blur` | `0.85`, `20px`        | Top bar translucency; `1` and `0px` under reduced transparency   |
| `--nx-scrim-alpha`                      | `0.48`                | Dialog backdrop (`--nx-scrim` at this alpha)                     |

### The accent

`#0a5bd8` on light and grey (6.0:1 on white, white on it 6.0:1); on dark and ink the fill is
`#2a6ff0` (white label 4.54:1) and links and focus use `#5b9bff` (7.1:1 on `#0b0b0e`). It is the
only colour for links, primary buttons, focus outlines, checked controls, active indicators and
text selection. Nothing else may be this blue except chart series 1 and the "low" severity, which
always carry a text label.

Inline links in running text are **underlined**: the accent is only 2.8:1 against body text
(2.5:1 on dark), below the 3:1 that WCAG 1.4.1 asks for when colour alone marks a link.
Standalone links ("Learn more", nav, card titles) may drop the underline because their position
already says "link"; they underline on hover.

### Status and severity

Status (`success`, `warning`, `danger`) and severity (`critical`, `high`, `medium`, `low`, `info`)
are text-safe on every surface and on their own tint (badges and banners). They never appear
without a word or an icon: "Critical" + filled octagon, "High" + filled triangle, "Medium" +
half-filled circle, "Low" + outline circle, "Info" + outline "i". The shapes, not the colours,
are the redundancy.

### Chart series

Six series in fixed order, each at least 3:1 against every surface it sits on: blue, teal,
orange, violet, magenta, olive-gold. Dark and ink scopes use the lighter set automatically. More
than six series: show the top five and group the rest as "Other" in `--nx-fg-muted`. Status
colours are reserved for status meaning (up/down, pass/fail), never for arbitrary series.

### Product art hues

One decorative hue per product, for illustrations, product visuals, icon tiles and the soft glow
behind a product hero. Never text, links, buttons, focus, status or chart series.

| Product           | Token                   | Hue                                              |
| ----------------- | ----------------------- | ------------------------------------------------ |
| Vigilo            | `--nx-art-vigilo`       | `#0f8a7a` teal                                   |
| NeuraWall         | `--nx-art-neurawall`    | `#7a4fd6` violet                                 |
| Linegist          | `--nx-art-linegist`     | `#2f9e44` green                                  |
| OmniFlow          | `--nx-art-omniflow`     | `#0e86b0` cyan                                   |
| CodeReviewer      | `--nx-art-codereviewer` | `#5b4fe0` indigo (continuity with today's brand) |
| Secure AI Gateway | `--nx-art-gateway`      | `#d9541a` ember                                  |
| AUREX             | `--nx-art-aurex`        | `#b8901e` gold                                   |
| Prism             | `--nx-art-prism`        | `#c2387a` magenta                                |
| CSPM              | `--nx-art-cspm`         | `#6a9a1f` lime                                   |

Art is drawn as flat shapes, fine lines and soft gradients from the product hue to transparent on
the section background. No stock photography, no 3D device mock-ups of third-party hardware.

---

## 4. Type

### Families

```css
--nx-font-sans:
  "Inter Variable", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
  "Helvetica Neue", Arial, sans-serif;
--nx-font-mono:
  ui-monospace, Menlo, Consolas, "Cascadia Mono", "Liberation Mono", "DejaVu Sans Mono", monospace;
```

- **Inter Variable** (SIL Open Font License 1.1) is the brand face on every platform, so
  headlines, numerals and metrics match everywhere. It is **self-hosted** by every app at
  `/fonts/InterVariable.woff2` and `/fonts/InterVariable-Italic.woff2` (from the official Inter
  release on GitHub, licence file shipped next to them as `/fonts/OFL.txt`). `theme.css` declares
  the `@font-face` rules; strict CSPs (`font-src 'self'`) pass with no change.
- `-apple-system` and `BlinkMacSystemFont` follow in the stack so platforms render a native face
  while Inter loads (`font-display: swap`) or if a product cannot ship the file. No system font
  file is ever bundled, copied or named in an `@font-face` rule.
- Inter's optical sizing is on (`font-optical-sizing: auto`), so display sizes get the tighter
  display cut automatically.
- Weights: 400 regular, 500 medium, 600 semibold; 700 bold only for display sizes.
- Tabular figures (`font-variant-numeric: tabular-nums`) for tables, KPIs, prices, timers,
  versions and the whole of AUREX (`table`, `[data-nx-numeric]`, `[data-nx-app="aurex"]` get it
  from `theme.css`).

### Marketing scale (fluid, 375 → 1440px)

| Step        | Size      | Line | Tracking | Weight | Use                                       |
| ----------- | --------- | ---- | -------- | ------ | ----------------------------------------- |
| `display-1` | 48 → 96px | 1.04 | -0.03em  | 700    | Home hero headline, one per page          |
| `display-2` | 40 → 72px | 1.06 | -0.028em | 700    | Product hero headline                     |
| `headline`  | 32 → 56px | 1.08 | -0.024em | 700    | Section titles                            |
| `title-1`   | 24 → 36px | 1.15 | -0.018em | 600    | Sub-section titles, pricing plan names    |
| `title-2`   | 20 → 24px | 1.25 | -0.012em | 600    | Tile titles, local nav product name       |
| `lead`      | 19 → 24px | 1.4  | -0.008em | 400    | Intro paragraph under a headline          |
| `body-lg`   | 17px      | 1.53 | -0.004em | 400    | Marketing body copy                       |
| `eyebrow`   | 14px      | 1.3  | 0        | 600    | Product name or category above a headline |
| `nav`       | 13px      | 1    | 0        | 400    | Top bar links                             |

Headlines are short (two lines at most on desktop), set in `--nx-fg`, never in the accent, and
never all caps. Use `text-wrap: balance` on headlines and `text-wrap: pretty` on leads.

### App scale (fixed, dense)

| Step             | Size / line | Weight | Use                                           |
| ---------------- | ----------- | ------ | --------------------------------------------- |
| `app-title`      | 22 / 28     | 600    | Page title in the page header                 |
| `app-heading`    | 17 / 24     | 600    | Card and section headings, dialog titles      |
| `app-subheading` | 15 / 22     | 600    | Group headings in forms and settings          |
| `app-body`       | 14 / 20     | 400    | Default app text, inputs, buttons             |
| `app-dense`      | 13 / 18     | 400    | Dense tables, logs, AUREX body                |
| `app-label`      | 12 / 16     | 500    | Column headers, field hints, badges           |
| `app-caption`    | 12 / 16     | 400    | Captions, axis labels, timestamps (the floor) |
| `app-kpi`        | 28 / 32     | 600    | KPI values (tabular)                          |
| `code`           | 13 / 20     | 400    | Mono: code, IDs, hashes                       |

12px is the floor everywhere, AUREX included (raised from 10.5px). `[data-nx-density="compact"]`
drops app body to 13px; nothing goes below 12px.

---

## 5. Grid and breakpoints

| Range         | Columns | Gutter (page edge) | Gap  | Notes                                            |
| ------------- | ------- | ------------------ | ---- | ------------------------------------------------ |
| < 640px       | 4       | 16px               | 16px | Single-column sections; mobile sheet nav         |
| 640 – 1023px  | 8       | 24px               | 16px | Two-up tiles; still the mobile nav               |
| 1024 – 1439px | 12      | 32px               | 24px | Desktop top bar, side nav visible in apps        |
| ≥ 1440px      | 12      | 40px               | 24px | Content caps at 1200px; visuals may go to 1440px |

- Containers: `--nx-container` 1200px (content), `--nx-container-wide` 1440px (full-bleed visuals,
  app shells), `--nx-container-text` 680px (long-form copy, about 70 characters).
- Tailwind: `sm:` (640) and `lg:` (1024) already match; `wide:` is added for 1440. New layouts do
  not use `md:` or `xl:`.
- Marketing sections pad `--nx-section-pad-y` (64 → 160px) top and bottom; the headline block sits
  `--nx-section-gap` (40 → 80px) above its visual.
- Reflow: every page works at 320px CSS width and at 400% zoom without horizontal scrolling,
  except data tables, which scroll inside their own container.

---

## 6. Spacing, radii, shadows, motion, layers

### Spacing (4px base)

`--nx-space-{0, px, 0-5, 1, 1-5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40}` = 0, 1, 2, 4, 6, 8,
12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128, 160px. Tailwind's default `--spacing: 0.25rem` is the
same base, so `p-4` = `--nx-space-4`.

- Inside components: 4 / 8 / 12px. Between related controls: 8–12px. Card padding: 16px (dense),
  24px (default). Between groups in a form: 32px.
- Marketing: 24px between headline and lead, 32px lead to CTAs, `--nx-section-gap` to visuals.

### Radii

| Token              | Value | Use                                                |
| ------------------ | ----- | -------------------------------------------------- |
| `--nx-radius-xs`   | 4px   | Badges, checkboxes, table chips                    |
| `--nx-radius-sm`   | 6px   | Small buttons, segmented items in apps             |
| `--nx-radius-md`   | 8px   | App buttons, inputs, selects                       |
| `--nx-radius-lg`   | 12px  | App cards, menus, popovers, toasts                 |
| `--nx-radius-xl`   | 18px  | Dialogs, product cards                             |
| `--nx-radius-2xl`  | 28px  | Marketing tiles, big product visuals               |
| `--nx-radius-pill` | 999px | Marketing buttons, search field, segmented control |

Nested radii: inner radius = outer radius − padding (a 28px tile with 12px padding holds a 16px
image corner).

### Shadows

`--nx-shadow-{xs, sm, md, lg, overlay}`. Light scopes use soft, low-opacity neutral shadows; dark
and ink scopes swap in deeper shadows plus a 1px white hairline at 5–8% so edges read. Cards on
white use `xs` plus a hairline; cards on grey use `xs` only; menus and popovers `md`; flyouts,
dialogs and toasts `overlay`. Never stack a shadow on a dark band just for decoration.

### Motion

| Token                    | Value | Use                                                                      |
| ------------------------ | ----- | ------------------------------------------------------------------------ |
| `--nx-duration-fast`     | 120ms | Hover, press, colour changes                                             |
| `--nx-duration-base`     | 200ms | Menus, tooltips, toggles, tabs                                           |
| `--nx-duration-moderate` | 280ms | Flyouts, sheets, toasts                                                  |
| `--nx-duration-slow`     | 400ms | Dialogs, page-level transitions                                          |
| `--nx-duration-reveal`   | 700ms | Scroll-in of marketing visuals                                           |
| `--nx-duration-move`     | 200ms | Transform of things that travel (tab indicator, segmented pill, drawers) |

| Movement token         | Value | Use                                        |
| ---------------------- | ----- | ------------------------------------------ |
| `--nx-reveal-distance` | 24px  | Scroll-in translate of marketing visuals   |
| `--nx-reveal-scale`    | 0.97  | Scroll-in scale of product visuals         |
| `--nx-enter-distance`  | 8px   | Flyouts, mobile menu and toasts sliding in |
| `--nx-enter-scale`     | 0.97  | Dialogs scaling in                         |
| `--nx-lift-distance`   | 2px   | Interactive cards rising on hover          |
| `--nx-press-scale`     | 0.98  | Button press                               |

Easings: `--nx-ease-standard` (most changes), `--nx-ease-out` (arriving), `--nx-ease-in`
(leaving), `--nx-ease-in-out` (moving between two places). Scroll-in reveals translate by
`--nx-reveal-distance` (24px) and scale from `--nx-reveal-scale` (0.97), once, never on re-scroll
upwards. Buttons press to `--nx-press-scale` (0.98).

Reduced motion (`prefers-reduced-motion: reduce`, handled in `tokens.css`): every distance 0,
every scale 1, reveal and move durations 0, every other duration 120ms so colour and opacity still
change; `scroll-behavior` becomes `auto`; a safety net stops keyframe animations. Components must
read the tokens, not literals, so they inherit this. No parallax, no autoplaying video without a pause control, no
content that flashes more than three times a second (WCAG 2.3.1). Reduced transparency makes the
top bar opaque.

### Layers

`--nx-z-raised` 10 (sticky table headers) · `sticky` 100 (local nav, app page header) · `topbar`
1000 · `flyout` 1010 (Products, search, mobile sheet) · `popover` 1050 · `scrim` 1100 · `dialog`
1110 · `toast` 1200 · `tooltip` 1300 · `skiplink` 1400. Use the tokens (`z-(--nx-z-dialog)` in
Tailwind); no other z-index values.

---

## 7. The global top bar

The same bar on onenexora.com and on every app and product subdomain.

### Desktop (≥ 1024px)

48px tall, full width, content in `--nx-container-wide` with page gutters.

```
[wordmark]   Products ▾   Platform   Developers   Docs   Pricing   Company        [⌕]  Sign in  [Console]
```

- **Left:** the wordmark (from config, 18px tall SVG, `aria-label` = brand name), linking to the
  apex.
- **Centre-left:** top-level links in `nav` type (13px, 400, `--nx-fg`), 24px apart. `Products`
  opens the flyout; the rest are plain links. Current section: weight 500 and a 2px indicator under
  the label in `--nx-focus` (passes 3:1 over any backdrop).
- **Right:** search button (20px icon, 32px target), `Sign in` (text link in `--nx-fg`), and
  `Console` (small pill, accent fill, 28px tall). Signed in: `Sign in` becomes a 28px avatar
  button opening the account menu (Account, Organisation, Billing, Sign out); `Console` stays.
- **Inside an app:** same bar. The search scopes to the app first (results from the app, then
  docs, then products). `Console` is hidden inside the console itself.
- **Colour:** `--nx-topbar-bg` at `--nx-topbar-alpha` (0.85) with a 20px backdrop blur and 180%
  saturation. Text and icons are always `--nx-fg`. `--nx-fg-muted` and accent-coloured text are
  **banned** inside the bar: over a black image they fall to 3.94:1 and 4.25:1. The Console pill
  carries its own white-on-accent label.
- **Light or dark bar:** the bar uses the light variant by default and switches to the dark variant
  (`data-nx-surface="dark"` on the header) while the section under its bottom edge is dark or ink
  (an `IntersectionObserver` on `[data-nx-surface]` sections). The change is a colour fade over
  `--nx-duration-base` (200ms; 120ms under reduced motion). Both variants were checked over black, white, and the light and
  dark backgrounds: text ≥ 10.09:1, focus ≥ 4.04:1.

### Products flyout

A full-width panel that drops from the bar (opaque `--nx-bg-raised`, `--nx-shadow-overlay`,
bottom radius 18px on wide screens), page below dimmed by the scrim at half `--nx-scrim-alpha`.

- **Grouped by category** from `packages/registry` (`categoryLabels`), in this order:
  - **Security:** Vigilo, NeuraWall, Linegist, CSPM
  - **AI:** Secure AI Gateway, AUREX
  - **Developer:** CodeReviewer
  - **Cloud:** Prism
  - OmniFlow joins the group its registry entry declares (it has no registry entry yet).
- **Each item:** a 32px rounded icon tile in the product's art hue, name (15px, 600, `--nx-fg`),
  one-line tagline from the registry (13px, `--nx-fg-muted`), status badge when not production
  ("Beta"). The item links to the product page `onenexora.com/<product>`; a secondary "Open"
  link goes to the product's app in the **same tab**.
- **Right column:** All products, Compare plans, What's new, Status.
- **Behaviour:** a disclosure (`<button aria-expanded aria-controls>`), not an ARIA menu. Opens on
  click or Enter/Space; on fine pointers also on hover after 150ms intent, closing 300ms after the
  pointer leaves bar and panel. Esc, the scrim, or the trigger closes it and returns focus to the
  trigger. Tab moves through the items in reading order. Opening: fade plus a `--nx-enter-distance` (8px) drop over
  280ms (`--nx-ease-out`); reduced motion: fade only, because the distance token is 0.

### Search

The search button (and `/` or Ctrl/⌘+K) opens a panel in the flyout layer: a 17px pill input,
then quick links (popular docs, products) until the visitor types, then grouped results (In this
app, Products, Docs, Developers) as a listbox (`role="combobox"` + `aria-activedescendant`).
Arrow keys move, Enter opens, Esc closes and restores focus. The search endpoint is a config value
so each subdomain can point it at its own index first.

### Mobile and tablet (< 1024px)

The bar shows the wordmark, the search button and a menu button (two horizontal lines, 44px
target). The menu opens a **full-screen sheet** (opaque `--nx-bg`, `--nx-z-flyout`):

- Top row: wordmark and a close button in the same positions as the bar.
- Top-level links at 28px/600 with 56px rows. `Products` expands in place into the category
  groups (no second screen), each product row with its icon tile and name.
- Bottom, pinned: `Console` (full-width accent pill) and `Sign in` (full-width secondary), or the
  account block when signed in.
- Body scroll locked, focus trapped in the sheet, Esc and the close button close it, focus returns
  to the menu button. Opening: fade plus a `--nx-enter-distance` slide down over 280ms; reduced motion: fade only.

### Scroll behaviour

- The bar is `position: sticky; top: 0` on every page and app, and never hides on scroll
  (predictable, and focused elements are never hidden by a reappearing bar).
- At scroll position 0 it has no bottom border; once scrolled, a 1px `--nx-hairline` appears.
- Product pages add a **local nav** below it (52px, sticky at `top: 48px`, `[data-nx-localnav]`):
  product name in `title-2` on the left, section links (Overview, Features, Security, Pricing,
  Docs) in 13px, and an `Open <product>` small accent pill on the right (same tab). Below 1024px
  the section links collapse into a "Sections" disclosure; the Open pill stays.
- `theme.css` sets `scroll-padding-top` to clear the bar (and the local nav where present), so
  anchored and focused elements are never covered (WCAG 2.4.11).

### Embedding on product subdomains

The shell ships as **`@nexora/shell`** (new package, `packages/shell`), built into one versioned,
self-hosted bundle that each product copies into its own static files (no CDN, no cross-origin
requests, so `script-src 'self'` and `font-src 'self'` pass):

```
/nx-shell/v1/nx-shell.css     tokens + shell styles, all classes prefixed .nx-shell / nx-
/nx-shell/v1/nx-shell.js      ~6 KB, no dependencies: flyout, search, sheet, scroll, bar variant
/nx-shell/v1/topbar.html      server-rendered markup partial
/nx-shell/v1/footer.html      server-rendered markup partial
/nx-shell/v1/wordmark.svg     from config at build time
/fonts/InterVariable*.woff2   when the product does not ship them already
```

- **Vanilla products** (OmniFlow, NeuraWall's static site, the Vite apps: CSPM, Prism, the
  NeuraWall console): include the HTML partial at build time, link the CSS, load the JS with
  `<script src="/nx-shell/v1/nx-shell.js" defer>`. No inline scripts or styles (CSP-safe).
  Configuration lives in `data-*` attributes on the root element, rendered by the server or build:
  `data-nx-brand`, `data-nx-apex`, `data-nx-console-url`, `data-nx-account-url`,
  `data-nx-search-url`, `data-nx-current-product`, `data-nx-signed-in`.
- **React apps** (NEXORA apps, Vigilo, Gateway, CodeReviewer, AUREX, Linegist): `import { NxTopBar,
NxFooter } from "@nexora/shell/react"`. The wrapper renders the same markup and imports the same
  CSS, takes `config` and `user` props, and reimplements the behaviour as hooks (it never loads
  `nx-shell.js`). React 18 and 19 are both supported (Prism runs React 18).
- The products list comes from `packages/registry` at build time; the brand name, wordmark, apex
  URL and legal entity come from one shell config file, so a rename is a config change.
- Isolation: shell CSS is scoped under `.nx-shell`, sets its own font, sizes and colours from the
  bundled tokens, and resets only inside its scope, so it renders the same under Tailwind 3's or
  4's preflight and under plain CSS.
- Versioning: products pin `v1`; breaking changes ship as `v2` beside it.

---

## 8. Footer

On the `grey` surface, full width, content in `--nx-container`.

1. **Footnotes** (optional, per page): numbered notes for claims on the page, 12px `--nx-fg-muted`,
   separated from the rest by a hairline.
2. **Link columns** (13px, `--nx-fg-muted` links that turn `--nx-fg` and underline on hover;
   column headings 13px/600 `--nx-fg`):
   - Products (by registry category, the same groups as the flyout)
   - Platform: Console, Account, Docs, Developers, API status
   - Resources: Pricing, Changelog, Security, Trust centre
   - Company: About, Contact, Press
   - Legal: Privacy, Terms, Cookies, Responsible disclosure, Imprint
3. **Bottom row:** "© {year} {legal entity}" (12px), region/language selector, and a status
   pill ("All systems normal" with a coloured dot **and** the words) linking to status.
4. **Below 640px** the columns become disclosure buttons (44px rows); the bottom row stacks.

---

## 9. Home page (onenexora.com), sections in order

| #   | Section              | Surface | Content                                                                                                                                                                                                                                            |
| --- | -------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Top bar              | —       | Light variant                                                                                                                                                                                                                                      |
| 2   | Hero                 | light   | Eyebrow (brand), `display-1` "Build. Secure. Operate.", `lead` one sentence, CTAs: Get started (accent pill, 44px) and Explore products (link with chevron). Below: one large platform visual (console and product UIs composed), revealed on load |
| 3   | Product family       | grey    | `headline`, then tiles grouped by category (Security, AI, Developer, Cloud): name, tagline, art-hue visual, "Learn more" (product page) and "Open" (app)                                                                                           |
| 4   | Featured product A   | dark    | Full-bleed: eyebrow product name, `headline`, `lead`, CTA pair, oversized product visual                                                                                                                                                           |
| 5   | Featured product B   | light   | Same template, visual left on desktop                                                                                                                                                                                                              |
| 6   | One platform         | grey    | "One account. One console." Identity, organisations, billing, API keys, status; console visual                                                                                                                                                     |
| 7   | Security and trust   | ink     | How data is handled, isolation, audit, compliance status, responsible disclosure; links to Security and Status                                                                                                                                     |
| 8   | Developers           | light   | API and SDK pitch, a short real code sample on an ink panel, links to Developers and Docs                                                                                                                                                          |
| 9   | Pricing teaser       | grey    | Free to start, plans per product, Compare plans                                                                                                                                                                                                    |
| 10  | Final call to action | light   | `headline` + one sentence + the two CTAs                                                                                                                                                                                                           |
| 11  | Footer               | grey    | §8                                                                                                                                                                                                                                                 |

Only real numbers and real screenshots of the products appear; no invented customer logos or
metrics.

---

## 10. Product page template (onenexora.com/&lt;product&gt;), in order

| #   | Section              | Surface                       | Content                                                                                                                                                                                                                             |
| --- | -------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Top bar              | —                             | Products flyout highlights the current product                                                                                                                                                                                      |
| 2   | Local nav            | light (translucent)           | Product name, section links, `Open <product>` pill (same tab); sticky under the bar                                                                                                                                                 |
| 3   | Hero                 | light                         | Eyebrow (category), `display-2` headline (the promise, not the name), `lead` = registry tagline, status badge if beta, CTAs: Open &lt;product&gt; (accent pill) and See pricing (link). Big product visual with a soft art-hue glow |
| 4   | Highlights           | light                         | Three or four short facts in a row (`title-2` + one line), real and verifiable                                                                                                                                                      |
| 5   | Features (3–5)       | alternate grey / dark / light | Each: eyebrow, `headline`, `body-lg` (max three sentences), one large visual; text and visual swap sides on desktop                                                                                                                 |
| 6   | How it works         | light                         | Three numbered steps with small visuals                                                                                                                                                                                             |
| 7   | Part of the platform | grey                          | Sign in with the NEXORA account, Console, API keys, billing, status: what the product inherits                                                                                                                                      |
| 8   | Security and privacy | ink                           | Data handling, retention, isolation, compliance status, link to the trust centre                                                                                                                                                    |
| 9   | Pricing              | light                         | Plans from the registry as cards; monthly/yearly segmented control; "Compare all plans"                                                                                                                                             |
| 10  | Resources            | grey                          | Docs, API reference, changelog, status, support                                                                                                                                                                                     |
| 11  | FAQ                  | light                         | Accordion (disclosure buttons), 5–8 questions                                                                                                                                                                                       |
| 12  | Final call to action | dark                          | `headline`, `Open <product>`, Talk to us                                                                                                                                                                                            |
| 13  | Footer               | grey                          |                                                                                                                                                                                                                                     |

The product's art hue appears only in its visuals and icon tile. Buttons, links and focus stay the
one accent on every product page.

---

## 11. App shell (dashboards)

```
┌──────────────────────── global top bar (48px) ─────────────────────────┐
├─────────────┬──────────────────────────────────────────────────────────┤
│ side nav    │ page header: breadcrumbs · title · description · actions │
│ 248px       ├──────────────────────────────────────────────────────────┤
│ (grey)      │ content canvas (grey) with white cards, tables, charts   │
└─────────────┴──────────────────────────────────────────────────────────┘
```

### Side nav

- 248px, `grey` surface, hairline on its right edge. Collapses to 56px (icons with tooltips) by
  a toggle that remembers its state per browser; below 1024px it becomes an off-canvas drawer
  opened from a menu button in the page header (focus trapped, Esc closes).
- Top: the product or app name (15px/600) and an organisation switcher (button, 36px).
- Items: 32px rows (36px in comfortable density), 14px, 16px icons, 8px radius. Hover:
  `--nx-bg-hover`. Current: `--nx-bg-selected`, weight 500, a 3px accent bar on the inner edge and
  `aria-current="page"`.
- Group labels: 12px/500 `--nx-fg-muted`, sentence case. At most two levels; deeper structure
  moves into tabs inside the page.
- Bottom: Docs, Support, What's new, and the collapse toggle.

### Page header

64px minimum, on the canvas: breadcrumbs (12px muted, `/` separators, last item is the page),
title (`app-title`), optional one-line description (14px muted), and actions on the right (at
most one primary button; the rest secondary or in an overflow menu). Tabs for sub-pages sit
directly under it. On long tables the header sticks (`--nx-z-sticky`) and shrinks to the title and
actions.

### Tables

- In a card (radius 12px) on the grey canvas, edge to edge inside the card.
- Header row: `--nx-bg-subtle`, `app-label` (12px/500, `--nx-fg-muted`), sticky inside the scroll
  container. Sortable headers are buttons with `aria-sort` and an arrow glyph.
- Rows: `--nx-row-h` (40px; 32px compact; 48px comfortable), `app-dense` text (13px), hairline
  dividers, tabular figures, numbers right-aligned, units in the header not the cell.
- Hover `--nx-bg-hover`; selected `--nx-bg-selected` with a checked checkbox in the first column.
  Bulk actions replace the table toolbar while rows are selected.
- Long text truncates with an ellipsis and a tooltip, and is full in the detail view; IDs and
  hashes in mono with a copy button.
- Severity, status and plan columns use badges (word + shape, never colour alone).
- Wider than the viewport: the table scrolls inside its card with the first column pinned; the
  page never scrolls sideways.
- Loading: skeleton rows in `--nx-bg-subtle` (static under reduced motion). Pagination or "Load
  more" below; totals in the toolbar ("1,284 findings").

### Forms

- One column, max 560px, labels above fields (13px/500 `--nx-fg`), hints below (12px muted),
  linked with `aria-describedby`.
- Required fields say "(required)" in the label; optional ones say nothing. No asterisk-only
  marks.
- Validate on submit and on blur after the first submit. Errors: `--nx-danger` text with an icon
  under the field, the field border in `--nx-danger`, `aria-invalid`, and an error summary at the
  top of the form linking to each field.
- Groups separated by 32px and an `app-subheading`; long settings forms get a sticky save bar
  ("Unsaved changes" + Discard + Save) that appears only when dirty.
- Never block paste, never time out a form without warning, never ask for information already
  given in the same flow (WCAG 3.3.7).

### Charts

- In cards with a title (`app-heading`), the time range control on the right, and the chart below.
- Series colours in token order; direct labels at line ends where they fit, otherwise a legend
  with text labels; never colour alone.
- Grid lines in `--nx-hairline` (decorative); axes and tick labels `app-caption` muted, tabular.
- Tooltips: `--nx-bg-raised`, `--nx-shadow-md`, value in `--nx-fg` tabular, series swatch plus
  name. Keyboard: the chart is focusable and arrow keys move between points; a "View as table"
  toggle gives the same data as a table.
- KPI cards: label (`app-label`), value (`app-kpi`), delta with sign, arrow glyph and
  success/danger colour, and the comparison period in muted text.

### Empty, error and loading states

| State      | Content                                                                                                  |
| ---------- | -------------------------------------------------------------------------------------------------------- |
| First use  | Small art-hue illustration (64–96px), `app-heading` title, one muted sentence, primary action, docs link |
| No results | "No findings match these filters", Clear filters (secondary)                                             |
| Error      | What failed in plain words, Retry (secondary), link to status, a request ID in mono to quote to support  |
| Loading    | Skeletons shaped like the content; a spinner only for actions under 2 seconds                            |
| Permission | Who can grant access, Request access (secondary)                                                         |

### Density

`data-nx-density` on the app shell or a single table: `compact` (32px rows, 32px controls, 13px
body) for logs (Linegist), findings (CSPM, Vigilo) and AUREX; default (40px) for most pages;
`comfortable` (48px rows, 40px controls) for settings and billing. Targets never drop below 24px.

### AUREX terminal notes

- AUREX keeps its gold identity through `--nx-art-aurex` in the wordmark, splash and marketing
  visuals only. Buttons, links, focus and selection use the platform accent; gold text is never
  used for data.
- Body 13px, dense tables 12–13px, **12px floor** (was 10.5px). Tabular figures everywhere; prices
  align on the decimal point (right-aligned, fixed decimals per instrument).
- Up/down: `--nx-success` / `--nx-danger` **plus** a ▲/▼ glyph and an explicit sign. Change
  flashes are a background tint for 600ms at most, never more than three times a second, and off
  under reduced motion.
- Panels in a grid separated by 1px hairline gaps; each panel has a 32px header (title, symbol,
  timeframe, overflow menu). Panels can be focused (outline) and maximised with the keyboard.
- Command bar on Ctrl/⌘+K for symbols and actions; every action has a keyboard path.
- The workspace may run on `data-nx-surface="ink"` (see [questions.md](questions.md)); account
  and settings pages stay light.
- Timestamps always show the time zone; data delays are labelled ("Delayed 15 min"). The "not
  investment advice" notice stays visible in the workspace footer.

---

## 12. Components

All sizes in px. "Focus" always means the global `:focus-visible` outline: 2px `--nx-focus`,
offset 2px, drawn with `outline` so it survives forced-colours mode. Inside scroll containers
(tables, AUREX panels, side nav, code blocks) an outset outline is clipped by `overflow`, so rows,
cells and items there use `outline-offset: -2px`; the ring then sits on the item's own hover or
selected fill, which the contrast check covers.

### Button

| Variant     | Rest                                       | Hover                       | Pressed                  |
| ----------- | ------------------------------------------ | --------------------------- | ------------------------ |
| Primary     | `--nx-accent` fill, `--nx-accent-fg` label | `--nx-accent-hover`         | scale `--nx-press-scale` |
| Secondary   | `--nx-fill-secondary`, `--nx-fg` label     | `--nx-fill-secondary-hover` | scale                    |
| Tertiary    | transparent, `--nx-link` label             | `--nx-bg-hover` fill        | scale                    |
| Destructive | `--nx-danger-fill`, `--nx-danger-fill-fg`  | `--nx-danger-fill-hover`    | scale                    |

- Sizes: sm 28 (12px padding, 13px), md 36 (16px padding, 14px), lg 44 (20–24px padding, 17px).
  App buttons radius 8px, weight 500; marketing CTAs are pills, lg, weight 500.
- One primary per view (page header, dialog, form). Icon-only buttons are 32–36px square with an
  `aria-label` and a tooltip.
- **Disabled:** `--nx-fill-secondary` with `--nx-fg-disabled` label, no hover, `cursor:
not-allowed`. Prefer `aria-disabled="true"` plus an explanation when the reason is not obvious,
  so the button stays focusable.
- **Loading:** a 16px spinner replaces the leading icon (or sits before the label), the label
  stays, width does not change, `aria-busy="true"`, clicks ignored.

### Link

`--nx-link`; hover `--nx-link-hover` with underline. Inline links in running text are always
underlined (1px, `text-underline-offset: 0.18em`). Standalone links may drop the underline at
rest. "Learn more" style links end with a chevron glyph and name their target for screen readers
("Learn more about Vigilo"). External links show an arrow-out glyph and keep the same tab unless
they leave the platform. Visited links keep the link colour.

### Input

36px (md) or 44px (marketing and touch), `--nx-bg-raised`, 1px `--nx-control-border`, radius 8,
12px horizontal padding, 14px text, placeholder `--nx-fg-muted` (never a substitute for a label).

| State     | Treatment                                                                    |
| --------- | ---------------------------------------------------------------------------- |
| Hover     | Border `--nx-fg-muted`                                                       |
| Focus     | Focus outline; border unchanged                                              |
| Invalid   | Border `--nx-danger`, error text with icon below, `aria-invalid="true"`      |
| Disabled  | `--nx-bg-subtle` fill, `--nx-fg-disabled` text, border `--nx-hairline`       |
| Read-only | `--nx-bg-subtle` fill, normal text, border `--nx-hairline`, still selectable |

Prefix/suffix slots (icons, units, a copy button) sit inside the border; textarea uses the same
rules with 8px vertical padding and vertical resize only.

### Select

Same box as Input with a 16px chevron on the right. Use the native `<select>` for simple lists
(best on mobile); use a combobox (`role="combobox"` + listbox) when the list needs search or rich
rows. Options: 32px rows, hover `--nx-bg-hover`, selected with a check glyph and weight 500, menu
on `--nx-bg-raised` with `--nx-shadow-md`, radius 12.

### Checkbox, radio and switch

- Checkbox 16px box, 1.5px `--nx-control-border`, radius 4; checked: `--nx-accent` fill with a
  white check; indeterminate: a white dash. The label is part of the target (24px minimum row).
- Radio: same with a circle and a 6px white dot when selected.
- Switch: 32×20 track; off `--nx-fill-secondary` with a `--nx-control-border` edge, on
  `--nx-accent`; 16px white thumb; state also written next to it when it changes something
  important ("On").
- Hover: border `--nx-fg-muted`. Invalid: border `--nx-danger` plus error text. Disabled:
  `--nx-hairline` border, `--nx-fg-disabled` label.

### Badge

20px tall, 8px horizontal padding, pill, `app-label` (12px/500). Variants: neutral
(`--nx-sev-info` on its tint), accent (`--nx-link` on `--nx-accent-tint`), success, warning, danger,
and the five severities (colour on its own tint, all ≥ 4.5:1), each with a leading shape glyph.
Product status: "Beta", "Alpha" as neutral badges. Badges are never interactive; a removable
filter is a Chip (a secondary button, sm, with an × and an `aria-label`).

### Card

`--nx-bg-raised`, radius 12 (app) or 28 (marketing tiles), padding 16/24 (app) or 32–48
(marketing). On white: hairline border plus `--nx-shadow-xs`; on grey: `--nx-shadow-xs` only; on
dark and ink: `--nx-bg-raised` with the dark shadow hairline. Interactive card: the whole card is
one link (title is the link, stretched), hover raises to `--nx-shadow-md` and moves up `--nx-lift-distance` (2px;
shadow only under reduced motion), focus outline around the card.

### Table

See [App shell: tables](#tables). Marketing comparison tables use 15px text, 56px rows, check
glyphs with hidden text ("Included"), and a sticky plan header.

### Tabs

40px tall, `app-body` 14px/500 labels in `--nx-fg-muted`, 24px apart, hairline under the whole
tab list. Hover: `--nx-fg`. Selected: `--nx-fg` plus a 2px `--nx-accent` indicator that slides
between tabs over `--nx-duration-move` (instant under reduced motion). `role="tablist"`, arrow keys move between tabs,
Home/End jump, activation follows focus only when panels are cheap to render. Overflowing tab
lists scroll horizontally with fade edges.

### Segmented control

For 2–5 mutually exclusive views or values (Monthly/Yearly, Day/Week/Month). Pill track
`--nx-fill-secondary`, 32px (36 on marketing), 2px inset; the selected segment is a
`--nx-bg-raised` pill with `--nx-shadow-xs`, a 1px `--nx-border-control` inset outline and a `--nx-fg` 500 label; others `--nx-fg` 400.
The outline is what meets WCAG 1.4.11 (>= 3:1 against the track); fill, weight and shadow alone do not. Built as
a radio group (`role="radiogroup"`) when it changes a value, as tabs when it switches panels.

### Toast

Bottom-right on desktop (24px from the edges), bottom-centre on mobile, max 3 stacked, 360px
wide. `--nx-bg-raised`, radius 12, `--nx-shadow-overlay`, 14px text, a status icon in the status
colour, an optional action (tertiary button) and a close button. `role="status"` (polite) for
confirmations, `role="alert"` for failures. Auto-dismiss after 6s, paused on hover and focus;
toasts with an action stay until dismissed. Enter: `--nx-enter-distance` rise plus fade (280ms); exit: fade
(200ms); reduced motion: fade only. Never the only place an error is reported.

### Dialog

Modal on the scrim (`--nx-scrim` at 0.48). `--nx-bg-raised`, radius 18, `--nx-shadow-overlay`,
width 480 (sm) / 640 (md) / 880 (lg), 24px padding. Title `app-heading`, body 14px, actions
bottom-right (secondary, then primary last; destructive replaces primary). Focus moves to the
first field or the least destructive action, is trapped, Esc and the close button close it and
focus returns to the trigger. Irreversible actions require typing the resource name. Enter:
fade plus scale from `--nx-enter-scale` (0.97; 400ms, `--nx-ease-out`); reduced motion: fade only. Below 640px the
dialog becomes a bottom sheet with an 18px top radius.

---

## 13. Accessibility rules

1. **Contrast is computed.** Change a colour, run `node docs/design/contrast.mjs`, commit
   `contrast.json`. CI should run `node docs/design/contrast.mjs --check`.
2. **Focus is always visible**: 2px outline, 2px offset (−2px inside scroll containers so
   `overflow` cannot clip it), `--nx-focus`, on every interactive element; never `outline: none` without a replacement. Sticky bars never cover the focused
   element (`scroll-padding-top`).
3. **Targets** at least 24×24 (WCAG 2.5.8); touch-first controls 44×44.
4. **Never colour alone**: status, severity, chart series, price moves, required fields and links
   in text all carry a word, glyph, pattern or underline.
5. **Keyboard everything**: skip link ("Skip to content") as the first focusable element; logical
   tab order; disclosure, dialog, tabs, combobox and grid follow the WAI-ARIA Authoring Practices.
6. **Landmarks and headings**: one `h1` per page; `header`, `nav` (labelled: "Global",
   "Product", "Sections"), `main`, `footer`; headings never skip levels.
7. **Motion and transparency** honour `prefers-reduced-motion` and `prefers-reduced-transparency`
   through the tokens.
8. **Forced colours** (Windows contrast themes): outlines, not box-shadows, for focus; keep
   1px transparent borders on filled buttons and cards so they stay visible; use `currentColor`
   for icons.
9. **Reflow and zoom**: no loss at 320px width or 200% text size; no fixed heights on text
   containers; `rem` sizes.
10. **Live updates**: async results announced politely (`aria-live="polite"`); errors with
    `role="alert"`; tables that refresh do not steal focus.
11. **Authentication** (Clerk): paste and password managers allowed, no cognitive puzzles
    (WCAG 3.3.8); errors say what to do.
12. **Language and copy**: `lang` on `html`; plain words; button labels are verbs ("Create key",
    not "OK").

---

## 14. Do and don't

| Do                                                                       | Don't                                                                    |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| One idea per marketing section, a very large headline and one big visual | Stack three ideas, two CTAs rows and a carousel in one section           |
| Use the one accent for every link, primary button and focus              | Colour a product's buttons or links in its art hue                       |
| Put product colour in visuals and the icon tile                          | Use art hues for text, status or chart series                            |
| Alternate light, grey, dark and ink deliberately with `data-nx-surface`  | Switch themes with `prefers-color-scheme` or nest dark in dark           |
| Keep `--nx-fg` for all text in the translucent top bar                   | Use muted or accent-coloured text in the bar                             |
| Underline inline links                                                   | Rely on the blue alone inside paragraphs                                 |
| Use tabular figures for every number that is compared or updated         | Let proportional digits jitter in tables, tickers and KPIs               |
| Read motion from the tokens                                              | Hard-code durations or animate layout without a reduced-motion path      |
| Self-host Inter Variable and the shell bundle                            | Load fonts or scripts from a CDN, or ship any system font file           |
| Read the brand name, wordmark and apex URL from config                   | Hard-code the brand name or domain in components                         |
| Show real screenshots and real numbers                                   | Invent metrics, logos or testimonials; imitate another company's imagery |
| Keep 12px as the smallest text anywhere                                  | Drop to 10–11px to fit a dense table; use compact density instead        |

---

## 15. Contrast results

`node docs/design/contrast.mjs` reads `tokens.css` and checks **481 pairs: all pass**
(WCAG 2.2 AA). That is 116 pairs in each of light, grey, dark and ink, plus 16 top-bar pairs (light and dark bar over
black, white, and the light and dark page backgrounds) and the tooltip. Lowest text ratio
**4.54:1** (white label on the accent fill on dark and ink), lowest UI ratio
**3.08:1** (accent indicator, such as a checked checkbox, on a hovered ink row).

Pairs checked in every surface: `fg` on bg, subtle, raised, hover, selected, accent-tint and both
secondary fills; `fg-muted` on bg, subtle, raised, hover, selected and secondary fill; `link` on
bg, subtle, raised, hover, selected, accent-tint; `link-hover`; button labels on accent and
destructive fills (rest and hover); each status and severity colour on bg, subtle, raised, hover
and its own tint, plus each on a selected row; and at 3:1 the control border, focus outline and
accent indicators (also on hovered and selected rows, where row checkboxes and switches sit),
invalid border, destructive edge and six chart series.

| Pair                                  | light | grey  | dark | ink   | Needs |
| ------------------------------------- | ----- | ----- | ---- | ----- | ----- |
| `fg` on `bg`                          | 16.79 | 15.52 | 17.7 | 15.98 | 4.5   |
| `fg-muted` on `bg`                    | 5.56  | 5.63  | 8.07 | 7.72  | 4.5   |
| `fg-muted` on `bg-hover`              | 4.79  | 4.97  | 6.28 | 6.07  | 4.5   |
| `accent` on `bg-hover`                | 5.16  | 4.89  | 3.37 | 3.08  | 3     |
| `link` on `bg`                        | 6     | 5.55  | 7.09 | 6.4   | 4.5   |
| `link` on `bg-selected`               | 5.16  | 4.94  | 5.65 | 5.25  | 4.5   |
| `accent-fg` on `accent`               | 6     | 6     | 4.54 | 4.54  | 4.5   |
| `danger-fill-fg` on `danger-fill`     | 5.63  | 5.63  | 4.88 | 4.88  | 4.5   |
| `success` on `success-tint`           | 5.27  | 5.27  | 6.64 | 6.64  | 4.5   |
| `warning` on `warning-tint`           | 5.03  | 5.03  | 7.67 | 7.67  | 4.5   |
| `danger` on `danger-tint`             | 4.88  | 4.88  | 5.9  | 5.9   | 4.5   |
| `sev-critical` on `sev-critical-tint` | 5.87  | 5.87  | 5.99 | 5.99  | 4.5   |
| `sev-high` on `sev-high-tint`         | 4.97  | 4.97  | 6.91 | 6.91  | 4.5   |
| `control-border` on `bg`              | 3.65  | 3.56  | 4.08 | 4.36  | 3     |
| `control-border` on `bg-raised`       | 3.65  | 3.85  | 3.68 | 3.76  | 3     |
| `focus` on `bg`                       | 6     | 5.55  | 7.09 | 6.4   | 3     |
| `chart-6` on `bg`                     | 4.92  | 4.55  | 9.78 | 8.83  | 3     |

Changes from the Daylight starting values, all made because a computed pair failed or sat on the
line:

| Token                                   | Daylight              | Now                   | Why                                                                         |
| --------------------------------------- | --------------------- | --------------------- | --------------------------------------------------------------------------- |
| `--nx-control-border` (light)           | `#8a8e97`             | `#82868f`             | 3.04:1 on the grey band; now 3.65 on white, 3.37 on grey wells              |
| `--nx-control-border` (grey)            | —                     | `#7e828b`             | Grey scope needs its own: 3.56 on `#f5f6f8`                                 |
| `--nx-control-border` (ink)             | `#6e727b`             | `#7a7e87`             | Inputs sit on ink cards (`#24252a`); now 3.76                               |
| `--nx-success` (light)                  | `#157a3d`             | `#137237`             | 4.41:1 on grey-scope hover rows; now ≥ 4.91 on every light and grey surface |
| `--nx-sev-high`, `--nx-chart-3` (light) | `#c2410c`             | `#b93d0b`             | 4.46:1 on grey wells; now ≥ 4.59                                            |
| `--nx-danger-fill` (dark, ink)          | `#c8241f`             | `#d92a24`             | 2.72:1 edge on ink cards; now 3.14 with a 4.88:1 white label                |
| `--nx-fg-muted` (grey, ink)             | `#66686f` / `#a3a6ae` | `#606269` / `#a8abb3` | Margin on grey hover rows and ink hover rows                                |
| `--nx-bg-hover` (ink)                   | `#2e3036`             | `#2a2c32`             | 2.91:1 for the accent indicator in a hovered row; now 3.08                  |
| `--nx-danger-on`                        | —                     | white / `#0b0b0e`     | New: keeps the legacy `destructive-foreground` readable on dark             |

Informational, deliberately not required: hairlines (1.27–1.47:1, decorative only), disabled
text (exempt), product art hues (decorative), and the two reasons for the top-bar rule: muted text
over a black backdrop 3.94:1, accent text 4.25:1.

---

## 16. Adopting it

1. Move `tokens.css` and `theme.css` into `packages/ui/src/` (replacing the dark-default tokens)
   and export them; replace the copy-pasted `@theme inline` blocks in the nine Tailwind v4 apps with
   the three imports at the top of `theme.css`.
2. Add `public/fonts/InterVariable*.woff2` and `OFL.txt` to each app; drop the literal
   `fontFamily` and `borderRadius` from `packages/auth/src/appearance.ts`.
3. Linegist (Tailwind 3.4): map the same names in `tailwind.config` as `hsl(var(--nx-…) /
<alpha-value>)` and import `tokens.css`.
4. CSPM and Prism (Vite, plain CSS), NeuraWall (static site and Vite console), OmniFlow (static
   HTML and vanilla SPA): import `tokens.css`, use `var(--nx-…)` directly, and vendor the shell
   bundle.
5. Build `packages/shell` (top bar, footer, local nav) with the vanilla bundle and the React
   wrapper; adopt it app by app.
6. Add `node docs/design/contrast.mjs --check` to CI.
