# Design language: questions for the owner

Only taste-level choices are listed here. Everything else in [README.md](README.md) is decided and
checked. Each question has a recommended answer; if you agree, nothing needs to change.

## 1. Final accent hue

The accent is a clear, slightly deep blue: `#0a5bd8` on light surfaces, `#2a6ff0` as a fill and
`#5b9bff` for links on dark. Today's brand is indigo (`#4f46e5`).

- **A. Keep the blue (recommended).** Reads as "action" without effort, sits well beside every
  product art hue, and passes with margin (6.0:1 on white).
- B. Shift towards indigo (around `#3b4fd8`) for continuity with today's brand. Closer to the
  CodeReviewer art hue, so that product would need a new one.
- C. A teal-blue (around `#0b6bb0`) to feel less familiar. Collides with the OmniFlow and Vigilo
  art hues.

Any new hue goes through `node docs/design/contrast.mjs` before it ships.

## 2. AUREX gold

AUREX keeps gold (`#b8901e`) only in its wordmark, splash and marketing visuals; inside the
terminal, buttons, links, focus and selection use the platform blue.

- **A. Gold as art only (recommended).** One platform, one accent; gold stays recognisable on the
  AUREX product page and in the app's wordmark.
- B. Gold also as the selected-row and active-panel indicator inside the terminal. More AUREX
  character, but it breaks the one-accent rule in exactly the dense views where consistency
  matters most.

## 3. Optional dark theme for dense consoles

The platform is light. Some dense views are often preferred dark (AUREX terminal, Linegist log
views, NeuraWall console).

- **A. Offer ink as a per-user choice in AUREX only, default light (recommended).** The tokens
  already support it (`data-nx-surface="ink"` on the workspace); account and settings stay light.
  Revisit for Linegist after usage data.
- B. Ink by default in AUREX, light everywhere else.
- C. No dark option anywhere.

Whatever the choice, it is a setting the user picks, never `prefers-color-scheme`.

## 4. Inter or the platform font first

The stack puts self-hosted Inter Variable first and the platform UI font second.

- **A. Inter first (recommended).** The same letterforms and numerals on every device; tabular
  figures and optical sizing are dependable.
- B. Platform font first, Inter as the fallback. Feels more native on each OS, but headlines and
  numbers render differently per device and the brand loses one of its few constants.

## 5. Display weight

Hero and section headlines are 700 with tight tracking.

- **A. 700 (recommended).** Strong at 72–96px on white without looking heavy, and distinct from
  the 600 used in apps.
- B. 600 for a lighter, more editorial voice; headlines then need a little more size to hold the
  page.

## 6. Marketing buttons: pill or rounded rectangle

Marketing CTAs are pills; app buttons are 8px rounded rectangles.

- **A. Pills on marketing, 8px in apps (recommended).** Friendly and clearly clickable on large
  pages; compact and aligned with tables and inputs in apps.
- B. 8px everywhere, for one shape language across the platform.

## 7. Product art hues

One decorative hue per product (teal Vigilo, violet NeuraWall, green Linegist, cyan OmniFlow,
indigo CodeReviewer, ember Gateway, gold AUREX, magenta Prism, lime CSPM).

- **A. Keep this set (recommended).** Nine distinct hues around the wheel, none of them the accent
  blue.
- B. Group hues by category (all security products in one family of greens and teals, AI in warm
  hues). Tidier as a system, but products in the same category become harder to tell apart at a
  glance.

## 8. How dark the dark band is

Dark sections use near-black `#0b0b0e`; the softer ink `#17181c` is used for security, developer
and code sections.

- **A. Both, as specified (recommended).** Near-black makes product visuals glow; ink is easier on
  the eyes for longer reading and code.
- B. Ink only, for a calmer site with less contrast between bands.
