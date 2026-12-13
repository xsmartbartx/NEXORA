import type { SvgArt } from "./svg-art";

/**
 * Renders one of the original drawings in `svg-art.ts`. The markup is static,
 * first-party and contains no scripts or event attributes, so it is inlined
 * as is; a drawing with a label is an image with that accessible name, one
 * without is decorative.
 */
export function SvgArtwork({ art, className }: { art: SvgArt; className?: string }) {
  return (
    <svg
      viewBox={art.viewBox}
      className={className}
      focusable="false"
      {...(art.label ? { role: "img", "aria-label": art.label } : { "aria-hidden": true })}
      dangerouslySetInnerHTML={{ __html: art.markup }}
    />
  );
}
