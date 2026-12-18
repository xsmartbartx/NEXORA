import type { Metadata } from "next";
import Link from "next/link";
import { getNavModel } from "@nexora/chrome";
import { getPublicProductProofs } from "@nexora/registry";
import { ProductProofGrid, proofEntries, totalTestsPassing } from "@/components/product-proof";
import { chromeConfig } from "@/lib/chrome-config";

export const metadata: Metadata = {
  title: "Proven, not promised",
  description:
    "Measured results for every NEXORA product: detection rates, false alarms and passing test suites, each with its method, its limits and the commit it was measured on.",
};

const nf = new Intl.NumberFormat("en-US");

export default function ProofPage() {
  const model = getNavModel(chromeConfig);
  const products = model.categories.flatMap((category) => category.products);
  const entries = proofEntries(products, getPublicProductProofs());

  return (
    <>
      <section className="hero" data-nx-surface="light" aria-labelledby="proof-title">
        <div className="nx-container center">
          <p className="t-eyebrow">Proof</p>
          <h1 className="t-display-1 mt-3" id="proof-title">
            Proven, not promised.
          </h1>
          <p className="t-lead mt-6">
            Every number on this page comes from a benchmark or test suite you can read and run.
            Each one says how it was measured and what it does not show.
          </p>
          <p className="proof-total mt-6">
            <strong>{nf.format(totalTestsPassing(entries))}</strong> automated tests passing across{" "}
            {entries.length} products. 0 failing.
          </p>
        </div>
      </section>

      <section className="section" data-nx-surface="grey" aria-labelledby="proof-results">
        <div className="nx-container">
          <h2 className="visually-hidden" id="proof-results">
            Results by product
          </h2>
          <ProductProofGrid entries={entries} variant="full" />
          <p className="t-body mt-6 proof-footnote">
            Benchmarks use labelled test data built for the purpose, not customer data, and no
            figure here is a customer quote or a projection. We have no independent audit yet; see
            the{" "}
            <Link href="/security/architecture" className="underline">
              security architecture
            </Link>{" "}
            for what is and is not in place.
          </p>
          <div className="cta-row">
            <a className="btn btn-primary btn-lg btn-pill" href={model.console.href}>
              Try it free
            </a>
            <Link className="link-more is-lg" href="/pricing">
              See pricing
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
