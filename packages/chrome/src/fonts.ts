import localFont from "next/font/local";

/**
 * Inter Variable (SIL Open Font License 1.1), from @fontsource-variable/inter,
 * self-hosted by next/font for every Next app that uses the chrome: the files
 * are copied into each app's build and served from its own origin, so no page
 * makes a third-party font request and a strict CSP (font-src 'self') passes.
 *
 * The "opsz" files carry both the weight (100-900) and optical-size axes.
 * Latin is preloaded; Latin Extended (Polish names on the legal pages, for
 * example) is a second family that the stack falls back to per glyph.
 *
 * Usage, in the root layout: put both `.variable` classes on <html> and start
 * the app's --nx-font-sans with var(--nx-font-inter), var(--nx-font-inter-ext).
 * Plain-CSS products use fonts.css instead.
 */
// next/font needs literal paths (it reads them at build time), relative to this file;
// the package is hoisted to the monorepo root's node_modules.
export const inter = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource-variable/inter/files/inter-latin-opsz-normal.woff2",
      weight: "100 900",
      style: "normal",
    },
    {
      path: "../../../node_modules/@fontsource-variable/inter/files/inter-latin-opsz-italic.woff2",
      weight: "100 900",
      style: "italic",
    },
  ],
  variable: "--nx-font-inter",
  display: "swap",
  fallback: [],
  adjustFontFallback: false,
});

export const interExtended = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource-variable/inter/files/inter-latin-ext-opsz-normal.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
  variable: "--nx-font-inter-ext",
  display: "swap",
  preload: false,
  fallback: [],
  adjustFontFallback: false,
});
