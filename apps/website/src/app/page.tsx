import Link from "next/link";
import {
  apiOrigin,
  getNavModel,
  Icon,
  IconTile,
  ListProductsRequest,
  type IconName,
} from "@nexora/chrome";
import { getProductPlans, getPublicProductProofs } from "@nexora/registry";
import { consoleKeys, gatewayDiagram, platform, vigiloReport } from "@/components/art/svg-art";
import { SvgArtwork } from "@/components/art/svg-artwork";
import { ProductFamily } from "@/components/product-family";
import { ProductProofGrid, proofEntries, totalTestsPassing } from "@/components/product-proof";
import { chromeConfig } from "@/lib/chrome-config";
import { countWord, hostOf } from "@/lib/format";

/** Shared platform services (each statement as on /security/architecture). */
const pillars: { icon: IconName; title: string; body: string }[] = [
  {
    icon: "user",
    title: "Identity",
    body: "Sign-in and sessions are handled by Clerk. NEXORA stores no passwords.",
  },
  {
    icon: "building",
    title: "Organisations",
    body: "Every API key, product and bill belongs to an organisation, not to one person.",
  },
  {
    icon: "card",
    title: "Billing",
    body: "Stripe-hosted checkout. Card data never reaches NEXORA.",
  },
  {
    icon: "key",
    title: "API keys",
    body: "Per-organisation keys, shown once and stored only as hashes.",
  },
  {
    icon: "pulse",
    title: "Status",
    body: `Live per-component checks, grouped by section, at ${hostOf(chromeConfig.statusUrl)}.`,
  },
];

/** Security facts, as stated on /security/architecture (footnote 1). */
const inPlace: { title: string; body: string }[] = [
  {
    title: "Isolation.",
    body: "Each app runs as its own container behind a TLS-terminating reverse proxy; HTTP is redirected to HTTPS.",
  },
  {
    title: "Data handling.",
    body: "PostgreSQL holds subscriptions, API key hashes and audit events. Redis holds rate-limit counters only, never customer data.",
  },
  {
    title: "Audit.",
    body: "API key changes, product usage and admin product-access changes are recorded with actor, organisation, outcome and time, and shown in Console.",
  },
  {
    title: "Backups.",
    body: "Databases nightly, with an off-site copy that expires after 30 days; whole server weekly (kept 27 days). All in one region.",
  },
  {
    title: "Code.",
    body: "CodeQL, Dependabot, secret scanning and push protection; every change builds and type-checks in CI before it can merge.",
  },
];

const notYet: { title: string; body: string }[] = [
  {
    title: "Compliance status.",
    body: "No SOC 2, ISO 27001 or other formal certification.",
  },
  {
    title: "Testing.",
    body: "No independent penetration test or third-party security audit yet.",
  },
  {
    title: "Resilience.",
    body: "Single-region, single-server hosting: no automatic failover, and backups are not replicated to a second region.",
  },
  {
    title: "SLA.",
    body: "No public-facing SLA while products are in beta.",
  },
];

export default function Home() {
  const model = getNavModel(chromeConfig);
  const products = model.categories.flatMap((category) => category.products);
  const bySlug = (slug: string) => products.find((product) => product.slug === slug);
  const vigilo = bySlug("vigilo");
  const gateway = bySlug("gateway");
  const proofs = proofEntries(products, getPublicProductProofs());
  const allBeta = products.length > 0 && products.every((product) => product.lifecycle === "beta");

  return (
    <>
      {/* Hero */}
      <section className="hero" data-nx-surface="light" aria-labelledby="hero-title">
        <div className="nx-container center">
          <p className="t-eyebrow">{model.brand}</p>
          <h1 className="t-display-1 mt-3" id="hero-title">
            Build. Secure. Operate.
          </h1>
          <p className="t-lead mt-6">
            {model.brand} is a technology platform for AI, security and cloud products.
          </p>
          <div className="cta-row">
            <a className="btn btn-primary btn-lg btn-pill" href={model.console.href}>
              Get started
            </a>
            <a className="link-more is-lg" href="#products">
              Explore products
            </a>
          </div>
        </div>
        <div className="nx-container-wide hero-visual">
          <figure className="platform-visual reveal">
            <SvgArtwork art={platform} />
          </figure>
        </div>
      </section>

      {/* Product family */}
      <section
        className="section"
        id="products"
        data-nx-surface="grey"
        aria-labelledby="family-title"
      >
        <div className="nx-container">
          <div className="section-head">
            <h2 className="t-headline" id="family-title">
              {countWord(products.length)} products. One platform.
            </h2>
            <p className="t-lead">
              Security, AI, developer and cloud tools, grouped the way the registry groups them.
              {allBeta ? " Every one is in beta today." : null}
            </p>
          </div>
          <ProductFamily categories={model.categories} />
        </div>
      </section>

      {/* Proof: measured results, not claims */}
      {proofs.length > 0 ? (
        <section className="section" data-nx-surface="light" aria-labelledby="proof-title">
          <div className="nx-container">
            <div className="section-head">
              <p className="t-eyebrow">Proven, not promised</p>
              <h2 className="t-headline" id="proof-title">
                Measured, with the limits stated.
              </h2>
              <p className="t-lead">
                {new Intl.NumberFormat("en-US").format(totalTestsPassing(proofs))} automated tests
                pass across {proofs.length} products, and{" "}
                {proofs.filter(({ proof }) => proof.kind === "benchmark").length} of them also have
                effectiveness benchmarks. Every figure links to how it was measured and what it does
                not show.
              </p>
            </div>
            <ProductProofGrid entries={proofs} variant="summary" />
            <div className="links-row">
              <Link className="link-more" href="/proof">
                See every result, method and limit
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {/* Featured product A */}
      {vigilo ? (
        <section
          className="section"
          data-nx-surface="dark"
          aria-labelledby="feat-a-title"
          data-art={vigilo.art}
        >
          <div className="nx-container center">
            <div className="section-head center">
              <p className="t-eyebrow">
                {vigilo.name}{" "}
                {vigilo.badge ? <span className="badge badge-neutral">{vigilo.badge}</span> : null}
              </p>
              <h2 className="t-headline" id="feat-a-title">
                A security report for any live URL.
              </h2>
              <p className="t-lead">
                Security headers, TLS configuration, exposed secrets and GDPR and legal-link
                presence, checked passively and returned as a scored report with fixes you can
                paste.
              </p>
            </div>
            <div className="cta-row">
              <Link className="btn btn-primary btn-lg btn-pill" href={vigilo.href}>
                Learn more<span className="visually-hidden"> about {vigilo.name}</span>
              </Link>
              <a className="link-more is-lg" href={vigilo.openHref}>
                Open {vigilo.name}
              </a>
            </div>
          </div>
          <div className="nx-container">
            <figure className="oversized glow art reveal">
              <SvgArtwork art={vigiloReport} />
            </figure>
          </div>
        </section>
      ) : null}

      {/* Featured product B */}
      {gateway ? (
        <section
          className="section"
          data-nx-surface="light"
          aria-labelledby="feat-b-title"
          data-art={gateway.art}
        >
          <div className="nx-container">
            <div className="feature is-flip">
              <div className="feature__text">
                <p className="t-eyebrow">
                  {gateway.name}{" "}
                  {gateway.badge ? (
                    <span className="badge badge-neutral">{gateway.badge}</span>
                  ) : null}
                </p>
                <h2 className="t-headline" id="feat-b-title">
                  One front door for every model call.
                </h2>
                <p className="t-lead">{gateway.tagline}</p>
                <p className="t-body">
                  Your org calls one endpoint with one key instead of a provider key copied into
                  every service. Every call is authenticated, rate-limited, checked against quotas,
                  a model allow-list and data-loss and injection policies, and written to an audit
                  log.
                </p>
                <div className="cta-row">
                  <Link className="btn btn-primary btn-lg btn-pill" href={gateway.href}>
                    Learn more<span className="visually-hidden"> about {gateway.name}</span>
                  </Link>
                  <a className="link-more is-lg" href={gateway.openHref}>
                    Open Gateway
                  </a>
                </div>
              </div>
              <figure className="feature__visual art glow reveal">
                <SvgArtwork art={gatewayDiagram} />
              </figure>
            </div>
          </div>
        </section>
      ) : null}

      {/* One platform */}
      <section className="section" data-nx-surface="grey" aria-labelledby="platform-title">
        <div className="nx-container">
          <div className="section-head">
            <p className="t-eyebrow">Platform</p>
            <h2 className="t-headline" id="platform-title">
              One account. One console.
            </h2>
            <p className="t-lead">
              Identity, organisations, billing, API keys and status are shared platform services.
              Products join them as they move onto the {model.brand} Core.
            </p>
          </div>
          <ul className="pillars">
            {pillars.map((pillar) => (
              <li className="pillar" key={pillar.title}>
                <Icon name={pillar.icon} />
                <h3>{pillar.title}</h3>
                <p>{pillar.body}</p>
              </li>
            ))}
          </ul>
          <figure className="section-visual reveal">
            <div className="visual-frame shadow-nx-lg">
              <SvgArtwork art={consoleKeys} />
            </div>
          </figure>
          <div className="links-row">
            <a className="link-more" href={model.console.href}>
              Open Console
            </a>
            <Link className="link-more" href="/platform">
              About the platform
            </Link>
          </div>
        </div>
      </section>

      {/* Security and trust */}
      <section className="section" data-nx-surface="ink" aria-labelledby="trust-title">
        <div className="nx-container">
          <div className="section-head">
            <p className="t-eyebrow">Security and trust</p>
            <h2 className="t-headline" id="trust-title">
              How it is built, said plainly.
            </h2>
            <p className="t-lead">
              What is in place today, and what is not yet, as stated in the{" "}
              <Link href="/security/architecture" className="underline">
                security architecture
              </Link>
              .
            </p>
          </div>
          <div className="facts">
            <article className="facts__card">
              <h3>
                <Icon name="check-circle" />
                In place today
              </h3>
              <ul className="facts__list">
                {inPlace.map((fact) => (
                  <li className="is-done" key={fact.title}>
                    <Icon name="check" />
                    <span>
                      <strong>{fact.title}</strong> {fact.body}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
            <article className="facts__card">
              <h3>
                <Icon name="minus-circle" />
                Not yet in place
              </h3>
              <ul className="facts__list">
                {notYet.map((fact) => (
                  <li className="is-gap" key={fact.title}>
                    <Icon name="minus-circle" />
                    <span>
                      <strong>{fact.title}</strong> {fact.body}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
          <div className="links-row">
            <Link className="link-more" href="/security/architecture">
              Security architecture
            </Link>
            <a className="link-more" href={model.status.href}>
              Status
            </a>
            <Link className="link-more" href="/legal/security">
              Responsible disclosure
            </Link>
          </div>
        </div>
      </section>

      {/* Developers */}
      <section className="section" data-nx-surface="light" aria-labelledby="dev-title">
        <div className="nx-container">
          <div className="dev-grid">
            <div className="feature__text">
              <p className="t-eyebrow">Developers</p>
              <h2 className="t-headline" id="dev-title">
                One API. One key. Every product.
              </h2>
              <p className="t-lead">
                The same registry that drives the website and Console is available as JSON, behind a
                single organisation-scoped API key.
              </p>
              <ol className="dev-steps">
                <li>
                  <span>
                    <strong className="text-nx-fg">Create an organisation.</strong> Every API key,
                    product and bill belongs to it.
                  </span>
                </li>
                <li>
                  <span>
                    <strong className="text-nx-fg">Generate an API key</strong> in Console. Shown
                    once, hashed at rest, revocable any time.
                  </span>
                </li>
                <li>
                  <span>
                    <strong className="text-nx-fg">Call the API.</strong> Plain JSON over HTTPS,
                    bearer-token auth, versioned at /v1.
                  </span>
                </li>
              </ol>
              <div className="cta-row">
                <a className="link-more is-lg" href={chromeConfig.developersUrl}>
                  Developers
                </a>
                <a className="link-more is-lg" href={`${chromeConfig.docsUrl}/quickstart`}>
                  Read the quickstart
                </a>
              </div>
            </div>
            <ListProductsRequest apiUrl={apiOrigin()} className="reveal" />
          </div>
        </div>
      </section>

      {/* Pricing teaser */}
      <section className="section" data-nx-surface="grey" aria-labelledby="pricing-title">
        <div className="nx-container">
          <div className="section-head">
            <p className="t-eyebrow">Pricing</p>
            <h2 className="t-headline" id="pricing-title">
              Free to start.
            </h2>
            <p className="t-lead">
              Most products have a free plan. Paid plans are per product, so you add only what you
              use.
            </p>
          </div>
          <div className="price-strip">
            {products.map((product) => {
              const plans = getProductPlans(product.slug);
              return (
                <article className="price-card" data-art={product.art} key={product.slug}>
                  <h3 className="price-card__head">
                    <IconTile art={product.art} />
                    {product.name}
                  </h3>
                  <dl>
                    {plans.length > 0 ? (
                      plans.map((plan) => (
                        <div key={plan.name}>
                          <dt>{plan.name}</dt>
                          <dd>
                            {plan.price_reference}
                            <br />
                            {plan.limits}
                          </dd>
                        </div>
                      ))
                    ) : (
                      <div>
                        <dt>Plans</dt>
                        <dd>
                          <Link href={`/pricing#${product.slug}`} className="underline">
                            See the pricing page
                          </Link>
                        </dd>
                      </div>
                    )}
                  </dl>
                </article>
              );
            })}
          </div>
          <div className="links-row">
            <Link className="link-more" href="/pricing">
              Compare plans
            </Link>
          </div>
        </div>
      </section>

      {/* Final call to action */}
      <section className="section" data-nx-surface="light" aria-labelledby="cta-title">
        <div className="nx-container center">
          <div className="section-head center">
            <h2 className="t-headline" id="cta-title">
              Start with one product.
            </h2>
            <p className="t-lead">
              Most products have a free plan, and Console brings them together as they join the{" "}
              {model.brand} Core.
            </p>
          </div>
          <div className="cta-row">
            <a className="btn btn-primary btn-lg btn-pill" href={model.console.href}>
              Get started
            </a>
            <a className="link-more is-lg" href="#products">
              Explore products
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
