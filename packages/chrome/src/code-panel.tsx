import type { ReactNode } from "react";
import { Icon } from "./icons";

/**
 * A code sample on the ink surface (marketing.css: `.code-panel`): a caption bar with a terminal
 * glyph, the sample's title and its language, over the code. The `pre` is a region named `label`
 * in the tab order, so the keyboard can scroll a long line (as the docs' TableScroll frame).
 * Syntax colours are the `tok-*` classes, contrast-checked as text on ink in scripts/contrast.mjs.
 */
export function CodePanel({
  title,
  language,
  label,
  className,
  children,
}: {
  title: string;
  language: string;
  /** Accessible name of the scrollable code. */
  label: string;
  /** Extra classes on the figure, e.g. `reveal`. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <figure className={className ? `code-panel ${className}` : "code-panel"} data-nx-surface="ink">
      <figcaption className="code-panel__bar">
        <span>
          <Icon name="terminal" />
        </span>
        <span>{title}</span>
        <span>{language}</span>
      </figcaption>
      <pre tabIndex={0} role="region" aria-label={label}>
        <code>{children}</code>
      </pre>
    </figure>
  );
}

/**
 * The platform's first call, as onenexora.com and developers.onenexora.com show it: list the
 * products with an organisation's API key. `apiUrl` is the API origin without a trailing slash
 * (`apiOrigin()`).
 */
export function ListProductsRequest({ apiUrl, className }: { apiUrl: string; className?: string }) {
  return (
    <CodePanel title="List products" language="curl" label="Example request" className={className}>
      <span className="tok-cmd">curl</span>
      {` ${apiUrl}/v1/products \\\n  `}
      <span className="tok-flag">-H</span>{" "}
      <span className="tok-str">&quot;Authorization: Bearer nx_live_your_key_here&quot;</span>
    </CodePanel>
  );
}
