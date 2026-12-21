import type { ReactNode } from "react";
import type { Product } from "@nexora/registry";
import { platformLinks } from "@nexora/shell";

/** The product's own hue from the design tokens; Linegist's record is still called "sentinel". */
function artHue(slug: string): string {
  return `var(--nx-art-${slug === "sentinel" ? "linegist" : slug}, var(--nx-accent))`;
}

/**
 * One product: what it is, one badge (its plan or its stage) and where to go. Products people can
 * use open their app; the rest lead to their page on the website, as in the product switcher.
 */
export function ProductCard({ product, badge }: Readonly<{ product: Product; badge: ReactNode }>) {
  const page = `${platformLinks().website}/products/${product.slug}`;
  const usable = product.lifecycle !== "concept" && product.lifecycle !== "alpha";
  const app = usable ? (product.app_url ?? product.url) : null;
  const hue = artHue(product.slug);

  return (
    <div className="flex flex-col rounded-xl border border-border bg-card p-5">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold"
          style={{
            backgroundColor: `hsl(${hue} / 0.14)`,
            color: `color-mix(in oklab, hsl(${hue}) 65%, hsl(var(--nx-fg)))`,
          }}
        >
          {product.short_name.charAt(0)}
        </span>
        <h3 className="min-w-0 flex-1 truncate font-semibold">{product.short_name}</h3>
        {badge}
      </div>
      <p className="mt-3 flex-1 text-sm text-muted-foreground">{product.tagline}</p>
      <p className="mt-4 flex gap-4 text-sm font-medium">
        {app ? (
          <a href={app} className="text-link hover:underline">
            Open<span className="sr-only"> {product.short_name}</span>
          </a>
        ) : null}
        <a href={page} className="text-muted-foreground hover:text-foreground hover:underline">
          Learn more<span className="sr-only"> about {product.short_name}</span>
        </a>
      </p>
    </div>
  );
}
