import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, IconTile, LocalNav, type IconName, type NavLink } from "@nexora/chrome";
import {
  categoryLabels,
  getChangelogForProduct,
  getProductCapabilities,
  getProductDocSections,
  getProductPlans,
  getPublicProducts,
  lifecycleLabels,
  type Product,
  type ProductLifecycle,
} from "@nexora/registry";
import { gatewayDiagram, tileArt, vigiloReport, type SvgArt } from "@/components/art/svg-art";
import { SvgArtwork } from "@/components/art/svg-artwork";
import { JsonLd } from "@/components/json-ld";
import { RegistryText } from "@/components/registry-text";
import { chromeConfig } from "@/lib/chrome-config";
import { hostOf } from "@/lib/format";

/** Only the registry's public products have a page; any other path is a 404. */
export const dynamicParams = false;

export function generateStaticParams() {
  return getPublicProducts().map((product) => ({ product: product.path }));
}

function getProductByPath(path: string): Product | undefined {
  return getPublicProducts().find((product) => product.path === path);
}

export async function generateMetadata(props: PageProps<"/[product]">): Promise<Metadata> {
  const { product: path } = await props.params;
  const product = getProductByPath(path);
  if (!product) return {};
  return {
    title: product.name,
    description: product.tagline,
    alternates: { canonical: `/${product.path}` },
    openGraph: { title: product.name, description: product.tagline, url: `/${product.path}` },
  };
}

/** What each lifecycle stage means for a visitor, in one or two plain sentences. */
const lifecycleCopy: Record<ProductLifecycle, (name: string) => string> = {
  concept: (name) => `${name} is a concept: an idea explored in Labs, with no public release.`,
  alpha: (name) => `${name} is in alpha: in development, with no public sign-up yet.`,
  beta: (name) =>
    `${name} is in beta: live and usable today. There is no public-facing SLA while it is in beta.`,
  production: (name) => `${name} is in production.`,
  maintenance: (name) =>
    `${name} is in maintenance: it keeps running and receives fixes, but no new features.`,
  retired: (name) => `${name} is retired.`,
};

/** Full-size drawings where the preview has one; every other product shows its tile art on a stage. */
const heroArt: Record<string, SvgArt> = {
  vigilo: vigiloReport,
  gateway: gatewayDiagram,
};

export default async function ProductPage(props: PageProps<"/[product]">) {
  const { product: path } = await props.params;
  const product = getProductByPath(path);
  if (!product) notFound();

  const capabilities = getProductCapabilities(product.slug);
  const plans = getProductPlans(product.slug);
  const docSections = getProductDocSections(product.slug);
  const changelog = getChangelogForProduct(product.slug);
  const category = categoryLabels[product.category];
  const badge = product.lifecycle === "production" ? null : lifecycleLabels[product.lifecycle];
  const openHref = product.app_url ?? product.url;
  const openLabel = `Open ${product.short_name}`;
  const art = heroArt[product.path];
  const stage = tileArt[product.path];
  const ownPricing =
    product.pricing_url && !product.pricing_url.startsWith(`${chromeConfig.apexUrl}/pricing`)
      ? product.pricing_url
      : undefined;

  const sections: NavLink[] = [
    { label: "Overview", href: "#overview" },
    ...(capabilities.length > 0 ? [{ label: "Capabilities", href: "#capabilities" }] : []),
    { label: "Status", href: "#status" },
    { label: "Pricing", href: "#pricing" },
    { label: "Resources", href: "#resources" },
  ];

  const resources: { icon: IconName; title: string; href?: string; body: ReactNode }[] = [
    ...(product.docs_url
      ? [
          {
            icon: "book" as const,
            title: "Docs",
            href: product.docs_url,
            body: `${product.short_name} documentation on ${hostOf(product.docs_url)}.`,
          },
        ]
      : []),
    ...docSections.map((section) => ({
      icon: "terminal" as const,
      title: section.title,
      href: `${chromeConfig.docsUrl}${section.path}`,
      body: `Getting started with ${product.short_name} on the platform docs.`,
    })),
    ...(product.api_url
      ? [
          {
            icon: "code" as const,
            title: "API",
            body: (
              <>
                Base URL <span className="mono">{product.api_url}</span>
              </>
            ),
          },
        ]
      : []),
    {
      icon: "history" as const,
      title: "Changelog",
      href: "/changelog",
      body:
        changelog.length > 0
          ? `Dated changes to ${product.short_name} that shipped to production.`
          : "Dated platform changes that shipped to production.",
    },
    {
      icon: "pulse" as const,
      title: "Status",
      href: chromeConfig.statusUrl,
      body: "Live per-component checks for the platform.",
    },
    {
      icon: "globe" as const,
      title: "Website",
      href: product.url,
      body: `${product.short_name} on ${hostOf(product.url)}.`,
    },
  ];

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: product.name,
          description: product.tagline,
          url: product.url,
          applicationCategory: category,
          ...(product.version ? { softwareVersion: product.version } : {}),
        }}
      />
      <LocalNav
        name={product.name}
        href={`/${product.path}`}
        sections={sections}
        open={{ label: openLabel, href: openHref }}
      />

      {/* Hero */}
      <section
        className="p-hero"
        id="overview"
        data-nx-surface="light"
        data-art={product.path}
        aria-labelledby="p-title"
      >
        <div className="nx-container center">
          <p className="t-eyebrow p-hero__meta">
            {category} {badge ? <span className="badge badge-neutral">{badge}</span> : null}
          </p>
          <h1 className="t-display-2 mt-3" id="p-title">
            {product.name}
          </h1>
          <p className="t-lead mt-6">{product.tagline}</p>
          <div className="cta-row">
            <a className="btn btn-primary btn-lg btn-pill" href={openHref}>
              {openLabel}
            </a>
            <a className="link-more is-lg" href="#pricing">
              See pricing
            </a>
          </div>
        </div>
        <div className="nx-container">
          {art ? (
            <figure className="oversized glow art reveal">
              <SvgArtwork art={art} />
            </figure>
          ) : stage ? (
            <figure className="oversized is-stage glow art reveal">
              <div className="p-stage">
                <SvgArtwork art={stage} />
              </div>
            </figure>
          ) : null}
        </div>
      </section>

      {/* Capabilities */}
      {capabilities.length > 0 ? (
        <section
          className="section pt-0"
          id="capabilities"
          data-nx-surface="light"
          aria-labelledby="cap-title"
        >
          <div className="nx-container">
            <h2 className="visually-hidden" id="cap-title">
              Capabilities
            </h2>
            <ul className={capabilities.length === 3 ? "highlights is-3" : "highlights"}>
              {capabilities.map((capability) => (
                <li key={capability.label}>
                  <h3>{capability.label}</h3>
                  <p>{capability.description}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {/* What it does today */}
      <section className="section" data-nx-surface="grey" aria-labelledby="about-title">
        <div className="nx-container-text">
          <div className="section-head">
            <p className="t-eyebrow">{product.name} today</p>
            <h2 className="t-headline" id="about-title">
              What it does, and what is next.
            </h2>
            <p className="t-body prose-code">
              <RegistryText text={product.description} />
            </p>
          </div>
        </div>
      </section>

      {/* Lifecycle, status and security */}
      <section className="section" id="status" data-nx-surface="ink" aria-labelledby="status-title">
        <div className="nx-container">
          <div className="section-head">
            <p className="t-eyebrow">Lifecycle and status</p>
            <h2 className="t-headline" id="status-title">
              Where {product.short_name} stands.
            </h2>
            <p className="t-lead">{lifecycleCopy[product.lifecycle](product.name)}</p>
          </div>
          <ul className="pillars is-3">
            <li className="pillar">
              <Icon name="layers" />
              <h3>
                Lifecycle
                {badge ? <span className="badge badge-neutral">{badge}</span> : null}
              </h3>
              <p>
                {product.name} is {/^[AEIOU]/.test(category) ? "an" : "a"} {category} product in the{" "}
                {chromeConfig.brand} registry, at the{" "}
                {lifecycleLabels[product.lifecycle].toLowerCase()} stage.
              </p>
            </li>
            <li className="pillar">
              <Icon name="pulse" />
              <h3>Status</h3>
              <p>
                {product.health_source
                  ? `Its health endpoint on ${hostOf(product.health_source)} is listed in the registry. `
                  : null}
                <a className="underline" href={chromeConfig.statusUrl}>
                  Live status
                </a>{" "}
                is on {hostOf(chromeConfig.statusUrl)}.
              </p>
            </li>
            <li className="pillar">
              <Icon name="shield" />
              <h3>Security</h3>
              <p>
                How the platform is built and hosted, and what is not in place yet, is in the{" "}
                <Link className="underline" href="/security/architecture">
                  trust centre
                </Link>
                . Report a vulnerability through{" "}
                <Link className="underline" href="/legal/security">
                  responsible disclosure
                </Link>
                .
              </p>
            </li>
          </ul>
        </div>
      </section>

      {/* Pricing */}
      <section
        className="section"
        id="pricing"
        data-nx-surface="light"
        aria-labelledby="price-title"
      >
        <div className="nx-container center">
          <div className="section-head center">
            <h2 className="t-headline" id="price-title">
              {plans.some((plan) => plan.price_reference === "$0") ? "Start free." : "Pricing."}
            </h2>
            <p className="t-lead">
              {plans.length > 0
                ? `${product.short_name} plans, from the ${chromeConfig.brand} product registry.`
                : `${product.name} plans and prices are on the ${chromeConfig.brand} pricing page.`}
            </p>
          </div>
          {plans.length > 0 ? (
            <div className="plans mx-auto max-w-[52rem] [grid-template-columns:repeat(auto-fit,minmax(min(100%,20rem),1fr))]">
              {plans.map((plan) => (
                <article className="plan text-left" key={plan.name}>
                  <h3>{plan.name}</h3>
                  <p className="plan__price">
                    <strong>{plan.price_reference}</strong>
                  </p>
                  <p className="plan__desc">{plan.limits}</p>
                  <a className="btn btn-secondary btn-lg btn-pill" href={openHref}>
                    {openLabel}
                  </a>
                </article>
              ))}
            </div>
          ) : null}
          <div className="links-row justify-center">
            {ownPricing ? (
              <a className="link-more" href={ownPricing}>
                Pricing on {hostOf(ownPricing)}
              </a>
            ) : null}
            {plans.length === 0 ? (
              <Link className="link-more" href={`/pricing#${product.slug}`}>
                See {product.short_name} plans
              </Link>
            ) : (
              <Link className="link-more" href="/pricing">
                Compare all plans
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Resources */}
      <section
        className="section"
        id="resources"
        data-nx-surface="grey"
        aria-labelledby="res-title"
      >
        <div className="nx-container">
          <div className="section-head">
            <h2 className="t-headline" id="res-title">
              Resources.
            </h2>
          </div>
          <ul
            className={
              resources.length === 3
                ? "resources is-3"
                : resources.length === 4
                  ? "resources is-4"
                  : "resources"
            }
          >
            {resources.map((resource) => (
              <li className="rcard" key={resource.title}>
                <Icon name={resource.icon} />
                <h3>
                  {resource.href ? (
                    resource.href.startsWith("/") ? (
                      <Link href={resource.href}>{resource.title}</Link>
                    ) : (
                      <a href={resource.href}>{resource.title}</a>
                    )
                  ) : (
                    resource.title
                  )}
                </h3>
                <p>{resource.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Final call to action */}
      <section
        className="section"
        data-nx-surface="dark"
        data-art={product.path}
        aria-labelledby="end-title"
      >
        <div className="nx-container center">
          <div className="section-head center">
            <div className="flex justify-center">
              <IconTile art={product.path} size="lg" />
            </div>
            <h2 className="t-headline" id="end-title">
              Try {product.short_name}.
            </h2>
            <p className="t-lead">{product.tagline}</p>
          </div>
          <div className="cta-row">
            <a className="btn btn-primary btn-lg btn-pill" href={openHref}>
              {openLabel}
            </a>
            <Link className="link-more is-lg" href="/company#contact">
              Talk to us
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
