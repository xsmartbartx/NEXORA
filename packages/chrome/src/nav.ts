import {
  categoryLabels,
  getPublicProducts,
  lifecycleLabels,
  type Product,
  type ProductCategory,
  type ProductLifecycle,
} from "@nexora/registry";

/**
 * The navigation model of the NEXORA top bar and footer, built from
 * @nexora/registry. Everything here is plain data (strings, arrays, objects),
 * so `getNavJson()` can hand the same model to repos that are not part of
 * this monorepo when the chrome is vendored into them.
 *
 * Brand name and URLs are configuration, not constants (the name is not
 * legally cleared): pass a `ChromeConfig`; `apexUrl: ""` means "this is the
 * apex site", so its own pages get relative links.
 */
export interface ChromeConfig {
  /** Brand name, used for the wordmark's accessible name and the footer. */
  brand: string;
  /** Origin of the apex site without a trailing slash, or "" on the apex site itself. */
  apexUrl: string;
  /**
   * Host of the apex site ("onenexora.com"), also on the apex site itself, where `apexUrl` is "".
   * A choice that holds on every NEXORA host, the theme, is saved in a cookie on this domain while
   * the page is on it or one of its subdomains; elsewhere (localhost, previews) it is host-only.
   */
  apexHost?: string;
  consoleUrl: string;
  accountUrl: string;
  docsUrl: string;
  developersUrl: string;
  statusUrl: string;
  /**
   * The top-level section this app is, on its own host ("docs" on docs.onenexora.com): its
   * link in the bar reads as the current section on every page. Omit on the apex site, where
   * the current section follows the path.
   */
  section?: ChromeSection;
}

/** Top-level sections that are an app on their own host rather than a path on the apex. */
export type ChromeSection = "developers" | "docs";

export const defaultChromeConfig: ChromeConfig = {
  brand: "NEXORA",
  apexUrl: "https://onenexora.com",
  apexHost: "onenexora.com",
  consoleUrl: "https://console.onenexora.com",
  accountUrl: "https://account.onenexora.com",
  docsUrl: "https://docs.onenexora.com",
  developersUrl: "https://developers.onenexora.com",
  statusUrl: "https://status.onenexora.com",
};

export interface NavLink {
  label: string;
  href: string;
  /**
   * Path prefix on the apex site that marks this link as the current section
   * (`aria-current`); absent for links to other hosts.
   */
  match?: string;
  /**
   * Always the current section: the app the chrome is rendered in (Docs on the docs host, see
   * `ChromeConfig.section`), whatever the path.
   */
  current?: boolean;
}

export interface NavProduct {
  /** Registry slug: the key billing and entitlements use (Linegist is "sentinel"). */
  slug: string;
  /** Public URL segment: the product page is at `/<path>` on the apex site. */
  path: string;
  name: string;
  tagline: string;
  category: ProductCategory;
  categoryLabel: string;
  lifecycle: ProductLifecycle;
  /** Lifecycle label shown as a badge; null once a product is in production. */
  badge: string | null;
  /** The product page on the apex site. */
  href: string;
  /** Where "Open" goes, in the same tab: the app, or the product's own site when it has no app URL. */
  openHref: string;
  /** Key of the product's decorative art hue and glyph (`--nx-art-<art>`). */
  art: string;
}

export interface NavCategory {
  id: ProductCategory;
  label: string;
  products: NavProduct[];
}

export interface FooterColumn {
  id: string;
  title: string;
  /** Sub-groups, used by the Products column (one per category). */
  groups?: { title: string; links: NavLink[] }[];
  links?: NavLink[];
}

export interface NavModel {
  brand: string;
  homeHref: string;
  categories: NavCategory[];
  /** The flyout's right-hand column. */
  explore: NavLink[];
  /** Top-level links after Products, in order. */
  links: NavLink[];
  signIn: NavLink;
  console: NavLink;
  status: NavLink;
  footer: FooterColumn[];
}

export interface SearchEntry {
  group: "Products" | "Pages" | "Docs" | "Developers";
  title: string;
  detail: string;
  href: string;
  art?: string;
  /** Shown as a quick link before the visitor types. */
  quick?: boolean;
}

/** Category order of the flyout, the sheet and the footer (design spec §7). */
export const categoryOrder: ProductCategory[] = ["security", "ai", "developer", "cloud"];

/**
 * Product order within a category (design spec §7), by registry slug:
 * Security is Vigilo, NeuraWall, Linegist ("sentinel"), CSPM; AI is the
 * Gateway, then AUREX; Cloud is Prism, then OmniFlow. Products not listed here follow in registry order.
 */
export const productOrder: string[] = [
  "vigilo",
  "neurawall",
  "sentinel",
  "cspm",
  "gateway",
  "aurex",
  "codereviewer",
  "prism",
  "omniflow",
];

function orderRank(slug: string): number {
  const rank = productOrder.indexOf(slug);
  return rank === -1 ? productOrder.length : rank;
}

/** Lifecycle stages that never appear in the global navigation. */
const hiddenLifecycles: ProductLifecycle[] = ["concept", "alpha", "retired"];

/** Products the global navigation lists: public, past alpha, in `productOrder`. */
export function getNavProducts(): Product[] {
  return getPublicProducts()
    .filter((product) => !hiddenLifecycles.includes(product.lifecycle))
    .map((product, index) => ({ product, index }))
    .sort((a, b) => orderRank(a.product.slug) - orderRank(b.product.slug) || a.index - b.index)
    .map(({ product }) => product);
}

function apex(config: ChromeConfig, path: string): string {
  return `${config.apexUrl}${path}`;
}

function toNavProduct(product: Product, config: ChromeConfig): NavProduct {
  return {
    slug: product.slug,
    path: product.path,
    name: product.name,
    tagline: product.tagline,
    category: product.category,
    categoryLabel: categoryLabels[product.category],
    lifecycle: product.lifecycle,
    badge: product.lifecycle === "production" ? null : lifecycleLabels[product.lifecycle],
    href: apex(config, `/${product.path}`),
    openHref: product.app_url ?? product.url,
    art: product.path,
  };
}

export function getNavModel(config: ChromeConfig = defaultChromeConfig): NavModel {
  const products = getNavProducts().map((product) => toNavProduct(product, config));
  const categories = categoryOrder
    .map((id) => ({
      id,
      label: categoryLabels[id],
      products: products.filter((product) => product.category === id),
    }))
    .filter((category) => category.products.length > 0);

  const link = (label: string, path: string): NavLink => ({
    label,
    href: apex(config, path),
    match: path,
  });
  // A top-level link to another app's host, current on every page of that app.
  const app = (label: string, href: string, section: ChromeSection): NavLink =>
    config.section === section ? { label, href, current: true } : { label, href };

  return {
    brand: config.brand,
    homeHref: apex(config, "/"),
    categories,
    explore: [
      link("All products", "/products"),
      link("Compare plans", "/pricing"),
      link("What's new", "/changelog"),
      { label: "Status", href: config.statusUrl },
    ],
    links: [
      link("Platform", "/platform"),
      app("Developers", config.developersUrl, "developers"),
      app("Docs", config.docsUrl, "docs"),
      link("Pricing", "/pricing"),
      link("Company", "/company"),
    ],
    signIn: { label: "Sign in", href: config.accountUrl },
    console: { label: "Console", href: config.consoleUrl },
    status: { label: "System status", href: config.statusUrl },
    footer: [
      {
        id: "products",
        title: "Products",
        groups: categories.map((category) => ({
          title: category.label,
          links: category.products.map((product) => ({
            label: product.name,
            href: product.href,
            match: `/${product.path}`,
          })),
        })),
      },
      {
        id: "platform",
        title: "Platform",
        links: [
          link("Overview", "/platform"),
          { label: "Console", href: config.consoleUrl },
          { label: "Account", href: config.accountUrl },
          { label: "Docs", href: config.docsUrl },
          { label: "Developers", href: config.developersUrl },
          { label: "API status", href: config.statusUrl },
        ],
      },
      {
        id: "resources",
        title: "Resources",
        links: [
          link("Pricing", "/pricing"),
          link("Solutions", "/solutions"),
          link("Marketplace", "/marketplace"),
          link("Bundle Builder", "/bundles"),
          link("Labs", "/labs"),
          link("Changelog", "/changelog"),
          link("Trust centre", "/security/architecture"),
        ],
      },
      {
        id: "company",
        title: "Company",
        links: [link("About", "/company"), link("Contact", "/company#contact")],
      },
      {
        id: "legal",
        title: "Legal",
        links: [
          link("Terms of Service", "/legal/terms"),
          link("Privacy Policy", "/legal/privacy"),
          link("Security", "/legal/security"),
        ],
      },
    ],
  };
}

/** The search panel's index: products, the main pages, docs and developers. */
export function getSearchIndex(model: NavModel): SearchEntry[] {
  const products: SearchEntry[] = model.categories.flatMap((category) =>
    category.products.map((product) => ({
      group: "Products" as const,
      title: product.name,
      detail: category.label,
      href: product.href,
      art: product.art,
      quick: true,
    })),
  );
  const pages: SearchEntry[] = [
    ...model.links.filter((item) => item.match),
    ...model.explore,
    ...(model.footer.find((column) => column.id === "resources")?.links ?? []),
    ...(model.footer.find((column) => column.id === "legal")?.links ?? []),
    model.console,
  ]
    .filter((item, index, all) => all.findIndex((other) => other.href === item.href) === index)
    .map((item) => ({
      group: "Pages" as const,
      title: item.label,
      detail: item.match ?? hostOf(item.href),
      href: item.href,
    }));
  const docs = model.links.find((item) => item.label === "Docs");
  const developers = model.links.find((item) => item.label === "Developers");
  return [
    ...products,
    ...(docs
      ? [
          {
            group: "Docs" as const,
            title: "Docs",
            detail: hostOf(docs.href),
            href: docs.href,
            quick: true,
          },
        ]
      : []),
    ...(developers
      ? [
          {
            group: "Developers" as const,
            title: "Developers",
            detail: hostOf(developers.href),
            href: developers.href,
          },
        ]
      : []),
    ...pages,
  ];
}

function hostOf(href: string): string {
  try {
    return new URL(href).host;
  } catch {
    return href;
  }
}

/**
 * The model as JSON, for the later rollout of the same bar and footer to
 * repos outside this monorepo (they render it from this file instead of
 * importing the registry).
 */
export function getNavJson(config: ChromeConfig = defaultChromeConfig): string {
  const model = getNavModel(config);
  return JSON.stringify({ ...model, search: getSearchIndex(model) }, null, 2);
}
