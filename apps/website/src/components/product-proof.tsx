import Link from "next/link";
import { IconTile, type NavProduct } from "@nexora/chrome";
import type { ProductProof } from "@nexora/registry";

const nf = new Intl.NumberFormat("en-US");

/** A commit or file on GitHub, so every number links to the code that produced it. */
function sourceHref(source: ProductProof["source"]): string {
  const ref = source.commit ?? "main";
  const path = source.path.split(" ")[0];
  return `https://github.com/${source.repo}/tree/${ref}/${path}`;
}

function measuredOn(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export interface ProofEntry {
  product: NavProduct;
  proof: ProductProof;
}

/**
 * The measured-results grid. `summary` is the home page band (headline and
 * test count per product); `full` is /proof (results, limits, method and the
 * source each number came from).
 */
export function ProductProofGrid({
  entries,
  variant,
}: {
  entries: ProofEntry[];
  variant: "summary" | "full";
}) {
  return (
    <ul className={`proof-grid${variant === "full" ? " is-full" : ""}`}>
      {entries.map(({ product, proof }) => (
        <li
          className="proof-card"
          data-art={product.art}
          key={product.slug}
          id={variant === "full" ? product.path : undefined}
        >
          <h3 className="proof-card__head">
            <IconTile art={product.art} />
            {variant === "summary" ? (
              <Link href={`/proof#${product.path}`}>{product.name}</Link>
            ) : (
              <Link href={product.href}>{product.name}</Link>
            )}
          </h3>
          <p className="proof-card__figure">{proof.headline}</p>
          <p className="proof-card__label">{proof.headline_label}</p>

          {variant === "full" ? (
            <>
              {proof.results.length > 0 ? (
                <ul className="proof-card__results">
                  {proof.results.map((result) => (
                    <li key={result}>{result}</li>
                  ))}
                </ul>
              ) : null}
              <dl className="proof-card__meta">
                <div>
                  <dt>Limits</dt>
                  <dd>{proof.limits}</dd>
                </div>
                <div>
                  <dt>How it was measured</dt>
                  <dd>{proof.method}</dd>
                </div>
              </dl>
            </>
          ) : null}

          <p className="proof-card__tests">
            <span className="proof-card__dot" aria-hidden="true" />
            {nf.format(proof.tests.passed)} tests pass, {nf.format(proof.tests.failed)} fail
            {variant === "full" ? (
              <>
                {" · "}measured {measuredOn(proof.measured_at)}
                {" · "}
                <a href={sourceHref(proof.source)} rel="noopener">
                  source{proof.source.commit ? ` @ ${proof.source.commit}` : ""}
                </a>
              </>
            ) : null}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Pairs each public product's proof record with its nav entry (name, art, page). */
export function proofEntries(
  products: NavProduct[],
  proofs: { product: { slug: string }; proof: ProductProof }[],
): ProofEntry[] {
  return proofs.flatMap(({ product, proof }) => {
    const nav = products.find((candidate) => candidate.slug === product.slug);
    return nav ? [{ product: nav, proof }] : [];
  });
}

/** Total tests passing across the given products. */
export function totalTestsPassing(entries: ProofEntry[]): number {
  return entries.reduce((sum, { proof }) => sum + proof.tests.passed, 0);
}
