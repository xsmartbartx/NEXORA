import type { Metadata } from "next";
import Link from "next/link";
import { chromeConfig } from "@/lib/chrome-config";
import { siteConfig } from "@/lib/site-config";
import { getPlansForProduct, type NativeProductId, type PlanTier } from "@nexora/billing/plans";
import { getProductBySlug, type Product } from "@nexora/registry";
import { buttonVariants, cn } from "@nexora/ui";

/** Display names come from the registry: the slug stays "sentinel", the visible name is Linegist. */
const nameOf = (slug: string): string => registryProduct(slug).short_name;

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Linegist, CSPM and Gateway are each free to start, with independent Starter, Pro, Business and Scale tiers. Vigilo, CodeReviewer, OmniFlow, Prism and AUREX start at $0; NeuraWall plans run from $149 a month to dedicated enterprise deployments. Yearly billing saves up to 20%.",
};

const consoleUrl = process.env.NEXT_PUBLIC_CONSOLE_URL ?? "https://console.onenexora.com";

/** Product URLs come from the registry, so this page can't drift from the product's real hosts. */
function registryProduct(slug: string): Product {
  const product = getProductBySlug(slug);
  if (!product) throw new Error(`Pricing lists "${slug}", which is not in the product registry`);
  return product;
}

const vigilo = registryProduct("vigilo");
const neurawall = registryProduct("neurawall");
const codereviewer = registryProduct("codereviewer");
const aurex = registryProduct("aurex");
// Not a registry field: the self-hosted install guide is the free plan's starting point.
const prismInstallUrl = "https://github.com/xsmartbartx/Prism/blob/main/docs/install.md";

function salesCta(product: string, plan: string): Tier["cta"] {
  const subject = encodeURIComponent(product + " " + plan);
  return { label: "Contact sales", href: `mailto:${siteConfig.contactEmail}?subject=${subject}` };
}

// Signs in with a NEXORA account and opens the organisation's OmniFlow workspace, made on first use.
const omniflowSignIn = `${chromeConfig.accountUrl}/sso/omniflow`;

const neurawallSales = (plan: string) => salesCta("NeuraWall", plan);
const aurexSales = (plan: string) => salesCta("AUREX", plan);

// Plans are bought in one place, NEXORA Console, whichever product they are for.
const consoleUpgrade = { label: "Upgrade in Console", href: `${consoleUrl}/billing` };

interface Tier {
  name: string;
  monthlyCents: number;
  yearlyCents: number;
  features: string[];
  cta: { label: string; href: string };
  highlighted?: boolean;
  /** Replaces the formatted monthly price, e.g. for a quoted range. */
  priceLabel?: string;
  /** Replaces the "or $X / year" line. */
  yearlyNote?: string;
}

interface ProductPricing {
  /** Registry slug: the section's anchor (/pricing#sentinel), so links keep working. */
  slug: string;
  product: string;
  summary: string;
  tiers: Tier[];
  /** Shown under the tier cards, e.g. professional services. */
  note?: string;
}

function formatLimit(limit: number | null | undefined, unit: string): string {
  return limit === null || limit === undefined
    ? `Unlimited ${unit}`
    : `${limit.toLocaleString("en-US")} ${unit} / month`;
}

const productFeatureUnit: Record<NativeProductId, string> = {
  sentinel: "scans",
  cspm: "scans",
  gateway: "requests",
};

const productSummary: Record<NativeProductId, string> = {
  sentinel: "Paste a log sample, find the anomalies worth a human's attention.",
  cspm: "Paste your cloud config, get real posture findings back.",
  gateway: "A governed, metered front door for every model call your org makes.",
};

// Each product's tiers come from the same plan catalog Console bills and
// Entitlements enforce against, so this page can't drift from them.
// Business is the natural "recommended" tier for most teams; Scale exists
// for the customer who'd otherwise need a custom quote.
function productTiers(product: NativeProductId): ProductPricing {
  const plans = getPlansForProduct(product);
  const feature = `${product}.scan` in plans[0]!.limits ? `${product}.scan` : "gateway.proxy";
  return {
    slug: product,
    product: nameOf(product),
    summary: productSummary[product],
    tiers: plans.map((plan) => ({
      name: plan.name,
      monthlyCents: plan.priceCents.month,
      yearlyCents: plan.priceCents.year,
      features: [
        formatLimit(plan.limits[feature], `${nameOf(product)} ${productFeatureUnit[product]}`),
        ...(plan.id === "business" || plan.id === "scale" ? ["Priority support"] : []),
      ],
      cta: plan.id === "free" ? { label: "Start free", href: consoleUrl } : consoleUpgrade,
      highlighted: plan.id === ("business" satisfies PlanTier),
    })),
  };
}

// Vigilo has its own richer feature list here, but the same two plans and prices as the
// catalogue (PLANS.vigilo in @nexora/billing and the Vigilo repo's
// packages/billing/src/vigilo_billing/plans.py).
const products: ProductPricing[] = [
  productTiers("sentinel"),
  productTiers("cspm"),
  productTiers("gateway"),
  {
    slug: "vigilo",
    product: nameOf("vigilo"),
    summary: "Security and compliance scanning for your live web apps.",
    tiers: [
      {
        name: "Free",
        monthlyCents: 0,
        yearlyCents: 0,
        features: ["1 target", "3 scans / month", "Passive checks"],
        cta: { label: "Start free", href: vigilo.url },
      },
      {
        name: "Pro",
        monthlyCents: 2900,
        yearlyCents: 29000,
        features: [
          "25 targets",
          "300 on-demand scans / month (monitoring scans not counted)",
          "Active checks on verified targets",
          "Daily monitoring",
          "API access and shareable reports",
          "White-label reports",
        ],
        cta: consoleUpgrade,
        highlighted: true,
      },
    ],
    note: "Plans are bought in NEXORA Console, billed together with your other NEXORA products.",
  },
  // NeuraWall plans mirror the "Pricing" sheet of NeuraWall_financial_marketing_model_2026.xlsx
  // and NeuraWall's own plan table (neurawall/modules/billing/plans.py), which
  // enforces node, retention and AI limits. Dedicated is sold by sales.
  // Claude: Community uses the offline advisor, Pro the customer's own Anthropic key, Business
  // and Enterprise a monthly call budget (the number is not published until it is decided).
  {
    slug: "neurawall",
    product: nameOf("neurawall"),
    summary: "AI-assisted firewall with human-approved, signed enforcement policy.",
    tiers: [
      {
        name: "Community",
        monthlyCents: 0,
        yearlyCents: 0,
        features: [
          "1 enforcement node",
          "7-day flow retention",
          "Offline AI advisor",
          "Community support",
          "Self-hosted",
        ],
        cta: { label: "Start free", href: neurawall.url },
      },
      {
        name: "Pro",
        monthlyCents: 14900,
        yearlyCents: 149000,
        features: [
          "5 enforcement nodes",
          "7-day flow retention",
          "Claude AI with your own Anthropic key (billed by Anthropic)",
          "Email support, 2 business days",
          "Self-hosted or managed",
        ],
        cta: consoleUpgrade,
      },
      {
        name: "Business",
        monthlyCents: 49900,
        yearlyCents: 499000,
        features: [
          "25 enforcement nodes",
          "30-day flow retention",
          "Claude AI included, up to a monthly call budget",
          "Priority support, 1 business day",
          "Managed or self-hosted",
        ],
        cta: consoleUpgrade,
        highlighted: true,
      },
      {
        name: "Enterprise",
        monthlyCents: 300000,
        yearlyCents: 3000000,
        features: [
          "100 enforcement nodes",
          "90-day flow retention",
          "Claude AI included, up to a monthly call budget",
          "Priority support",
          "Managed or self-hosted",
        ],
        cta: consoleUpgrade,
      },
      {
        name: "Enterprise Dedicated",
        monthlyCents: 500000,
        yearlyCents: 0,
        priceLabel: "$5,000–15,000",
        yearlyNote: "Quoted per deployment",
        features: [
          "Custom node count and retention",
          "Dedicated deployment",
          "Custom AI configuration",
          "Guided onboarding",
        ],
        cta: neurawallSales("Enterprise Dedicated"),
      },
    ],
    note: "Buy a plan in NEXORA Console, then link your installation with an API key from there. Professional services — architecture, deployment and training — at $125 per hour.",
  },
  // CodeReviewer's plans mirror its own plan table (src/lib/billing/plans.ts in the
  // CodeReviewer repository), which enforces the review quota. The prices are Core's
  // (packages/billing/src/plans.ts). A plan is per GitHub account linked to the organisation.
  {
    slug: "codereviewer",
    product: nameOf("codereviewer"),
    summary: "A Claude review on every GitHub pull request, with inline fixes and merge checks.",
    tiers: [
      {
        name: "Free",
        monthlyCents: 0,
        yearlyCents: 0,
        features: [
          "20 reviews / month",
          "Public and private repositories",
          "Up to 50 files a review",
        ],
        cta: { label: "Start free", href: codereviewer.url },
      },
      {
        name: "Pro",
        monthlyCents: 3900,
        yearlyCents: 39000,
        features: [
          "250 reviews / month",
          "Incremental reviews on every push",
          "Request-changes workflow and checks",
          "Up to 150 files a review",
        ],
        cta: consoleUpgrade,
        highlighted: true,
      },
      {
        name: "Team",
        monthlyCents: 14900,
        yearlyCents: 149000,
        features: ["1,000 reviews / month", "Everything in Pro", "Up to 300 files a review"],
        cta: consoleUpgrade,
      },
    ],
    note: "Plans apply per GitHub account that installs CodeReviewer. Buy a plan in NEXORA Console, then link your GitHub account to the organisation in CodeReviewer.",
  },
  // Prism's plans mirror its own plan table (PLANS in server/services/licensing.py in the Prism
  // repository). A plan is per Prism instance, which reads it from Core with an API key.
  {
    slug: "prism",
    product: nameOf("prism"),
    summary:
      "Excel and CSV files in; typed, versioned datasets, charts and share links out — self-hosted or at prism.onenexora.com.",
    tiers: [
      {
        name: "Community",
        monthlyCents: 0,
        yearlyCents: 0,
        features: [
          "Up to 5 users",
          "10 datasets, 5 dashboards",
          "Charts, share links and exports",
          "Audit log and backups",
        ],
        // The hosted instance is invite-only (Prism has no public sign-up), so the free plan
        // starts with the self-hosted install guide.
        cta: { label: "Install free", href: prismInstallUrl },
      },
      {
        name: "Pro",
        monthlyCents: 4900,
        yearlyCents: 49000,
        features: [
          "Up to 25 users, 3 workspaces",
          "Unlimited datasets and dashboards",
          "Embedding and API keys",
          "Your brand on shared pages",
        ],
        cta: consoleUpgrade,
        highlighted: true,
      },
      {
        name: "Business",
        monthlyCents: 19900,
        yearlyCents: 199000,
        features: [
          "Unlimited users and workspaces",
          "Client-facing dashboards",
          "2 GB uploads",
          "Priority support",
        ],
        cta: consoleUpgrade,
      },
    ],
    note: "Plans apply per Prism instance. Buy one in NEXORA Console, then link the instance with an API key from there. Prism 1.24 or later is needed; it sends NEXORA only that key, and Community contacts nobody.",
  },
  // OmniFlow's own plan table (billing/catalog.ts in the Omniflow repository) enforces the run
  // limits, which match the catalogue read here. No feature is held back from a smaller plan.
  {
    slug: "omniflow",
    product: nameOf("omniflow"),
    summary:
      "Durable workflows without the cluster: checked before they run, with approvals, rollback and an audit log.",
    tiers: getPlansForProduct("omniflow").map((plan) => ({
      name: plan.name,
      monthlyCents: plan.priceCents.month,
      yearlyCents: plan.priceCents.year,
      features: [
        formatLimit(plan.limits["omniflow.run"], "workflow runs"),
        ...(plan.id === "free"
          ? ["Approvals and rollback", "Dry runs, not counted as runs", "Hash-chained audit log"]
          : ["Every feature in Free"]),
      ],
      cta: plan.id === "free" ? { label: "Start free", href: omniflowSignIn } : consoleUpgrade,
      highlighted: plan.id === ("pro" satisfies PlanTier),
    })),
    note: "Plans apply per NEXORA organisation and are sold monthly. Start free with your NEXORA account, then buy a plan in NEXORA Console. At the limit, new runs are refused until the next calendar month or an upgrade; there are no overage charges.",
  },
  // AUREX's plans mirror its own plan table (PLANS in security/plans.py in the Aurex repository)
  // and the prices it shows on aurex.onenexora.com/pricing. Quant and Enterprise are priced by sales.
  {
    slug: "aurex",
    product: nameOf("aurex"),
    summary:
      "A financial research terminal: sourced market data, evidence-first answers, portfolios, backtests and an impact graph — at aurex.onenexora.com.",
    tiers: [
      {
        name: "Community",
        monthlyCents: 0,
        yearlyCents: 0,
        features: [
          "Public and demonstration data",
          "Charts, screener and one watchlist",
          "Portfolio analytics",
          "5 research questions a day",
        ],
        cta: { label: "Start free", href: `${aurex.url}/signup` },
      },
      {
        name: "Pro",
        monthlyCents: 2900,
        yearlyCents: 0,
        features: [
          "25 research questions a day",
          "Alerts, screener and reports",
          "Scenarios and simulations",
          "10 portfolios, 20 watchlists",
        ],
        cta: aurexSales("Pro"),
        highlighted: true,
      },
      {
        name: "Business",
        monthlyCents: 9900,
        yearlyCents: 0,
        features: [
          "Backtesting with costs, API keys and export",
          "Up to 25 team members, roles and audit trail",
          "80 research questions a day",
          "Shared impact-graph links",
        ],
        cta: aurexSales("Business"),
      },
    ],
    note: "Plans apply per AUREX organisation. Quant (backtesting, API keys and data export for one analyst) and Enterprise (licensed data, self-hosted or dedicated deployments) are priced by sales. AUREX provides analysis and simulation, not investment advice.",
  },
];

function formatUsd(cents: number): string {
  // Cents only when there are any: $86.40, not $86.4; $29, not $29.00.
  const amount = (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `$${amount}`;
}

/** Computed from the actual numbers rather than a hardcoded "two months free"/"20% off" string, since different products round their annual discount slightly differently. */
function yearlyDiscountPct(monthlyCents: number, yearlyCents: number): number {
  return Math.round((1 - yearlyCents / (monthlyCents * 12)) * 100);
}

export default function PricingPage() {
  const bundled = (["sentinel", "cspm", "gateway"] as const).map(nameOf);
  return (
    <>
      <section className="p-hero" data-nx-surface="light" aria-labelledby="pricing-title">
        <div className="nx-container center">
          <p className="t-eyebrow">{siteConfig.name}</p>
          <h1 className="t-display-2 mt-3" id="pricing-title">
            Pricing.
          </h1>
          <p className="t-lead mt-6">
            Start free. Upgrade when you need more — monthly, or yearly for a discount. Prices in US
            dollars; cancel anytime.
          </p>
          <p className="t-body t-muted center mt-6 max-w-[var(--nx-container-text)]">
            Using two or three of {bundled[0]}, {bundled[1]} and {bundled[2]} together?{" "}
            <Link href="/bundles" className="text-link underline underline-offset-2">
              Build a bundle
            </Link>{" "}
            and check out for one combined, discounted price.
          </p>
        </div>
      </section>

      <section className="section pt-0" data-nx-surface="light" aria-label="Plans by product">
        <div className="nx-container flex flex-col gap-16">
          {products.map((product) => (
            <section
              key={product.slug}
              id={product.slug}
              className="scroll-mt-28"
              aria-labelledby={`${product.slug}-title`}
            >
              <h2 className="t-title-1" id={`${product.slug}-title`}>
                {product.product}
              </h2>
              <p className="mt-2 max-w-[var(--nx-container-text)] text-muted-foreground">
                {product.summary}
              </p>
              <div
                className={cn(
                  "mt-6 grid gap-4 sm:grid-cols-2",
                  // Five plans squeeze below ~1200px: wrap them three to a row.
                  product.tiers.length > 2 && "lg:grid-cols-3",
                )}
              >
                {product.tiers.map((tier) => (
                  <div
                    key={tier.name}
                    className={cn(
                      "flex flex-col rounded-xl border bg-card p-6",
                      tier.highlighted ? "border-primary/60" : "border-border",
                    )}
                  >
                    <h3 className="text-lg font-semibold">{tier.name}</h3>
                    <p className="mt-3">
                      <span className="text-4xl font-semibold tracking-tight">
                        {tier.priceLabel ?? formatUsd(tier.monthlyCents)}
                      </span>
                      <span className="whitespace-nowrap text-muted-foreground"> / month</span>
                    </p>
                    <p className="mt-1 min-h-5 text-sm text-muted-foreground">
                      {tier.yearlyNote ??
                        (tier.yearlyCents > 0
                          ? `or ${formatUsd(tier.yearlyCents)} / year — save ${yearlyDiscountPct(tier.monthlyCents, tier.yearlyCents)}%`
                          : "")}
                    </p>
                    <ul className="mt-6 flex flex-1 flex-col gap-2 text-sm">
                      {tier.features.map((feature) => (
                        <li key={feature} className="flex gap-2">
                          <span aria-hidden className="text-link">
                            ✓
                          </span>
                          {feature}
                        </li>
                      ))}
                    </ul>
                    <a
                      href={tier.cta.href}
                      className={cn(
                        "mt-6",
                        buttonVariants({
                          size: "md",
                          variant: tier.highlighted ? "primary" : "outline",
                        }),
                        "h-auto min-h-10 px-3 py-2 text-center whitespace-normal",
                      )}
                    >
                      {tier.cta.label}
                    </a>
                  </div>
                ))}
              </div>
              {product.note && (
                <p className="mt-4 max-w-[var(--nx-container-text)] text-sm text-muted-foreground">
                  {product.note}
                </p>
              )}
            </section>
          ))}
        </div>
      </section>
    </>
  );
}
