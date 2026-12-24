import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IconTile } from "@nexora/chrome";
import {
  categoryLabels,
  getAllProducts,
  getProductBySlug,
  getProductCapabilities,
  lifecycleLabels,
} from "@nexora/registry";
import { RegistryText } from "@/components/registry-text";

/**
 * Registry records that are not public (Labs-stage products; there are none
 * today), linked from /labs. Every public product has its page at
 * /<path> instead, and /products/<slug> redirects there (next.config.ts).
 */
export const dynamicParams = false;

function getLabsRecords() {
  return getAllProducts().filter((product) => product.visibility !== "public");
}

export function generateStaticParams() {
  return getLabsRecords().map((product) => ({ slug: product.slug }));
}

export async function generateMetadata(props: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const product = getProductBySlug(slug);
  if (!product) return {};
  return {
    title: product.short_name,
    description: product.tagline,
    robots: { index: false },
  };
}

export default async function LabsProductPage(props: PageProps<"/products/[slug]">) {
  const { slug } = await props.params;
  const product = getLabsRecords().find((record) => record.slug === slug);
  if (!product) notFound();

  const capabilities = getProductCapabilities(product.slug);

  return (
    <>
      <section
        className="p-hero"
        data-nx-surface="light"
        data-art={product.path}
        aria-labelledby="p-title"
      >
        <div className="nx-container center">
          <div className="flex justify-center">
            <IconTile art={product.path} size="lg" />
          </div>
          <p className="t-eyebrow p-hero__meta mt-6">
            {categoryLabels[product.category]}{" "}
            <span className="badge badge-neutral">{lifecycleLabels[product.lifecycle]}</span>
          </p>
          <h1 className="t-display-2 mt-3" id="p-title">
            {product.name}
          </h1>
          <p className="t-lead mt-6">{product.tagline}</p>
          <div className="cta-row">
            <Link className="btn btn-primary btn-lg btn-pill" href="/company#contact">
              Get in touch
            </Link>
            <Link className="link-more is-lg" href="/labs">
              Back to Labs
            </Link>
          </div>
        </div>
      </section>

      <section className="section" data-nx-surface="grey" aria-labelledby="about-title">
        <div className="nx-container-text">
          <div className="section-head">
            <p className="t-eyebrow">In Labs</p>
            <h2 className="t-headline" id="about-title">
              Not yet a public release.
            </h2>
            <p className="t-body prose-code">
              <RegistryText text={product.description} />
            </p>
            <p className="t-body">
              {product.short_name} is at the {lifecycleLabels[product.lifecycle].toLowerCase()}{" "}
              stage: there is no SLA and no public sign-up yet.
            </p>
          </div>
          {capabilities.length > 0 ? (
            <ul className="highlights mt-12">
              {capabilities.map((capability) => (
                <li key={capability.label}>
                  <h3>{capability.label}</h3>
                  <p>{capability.description}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>
    </>
  );
}
