import { ListProductsRequest } from "@nexora/chrome";
import { chromeConfig } from "@/lib/chrome-config";
import { docsLink } from "@/lib/nav";

const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.onenexora.com").replace(/\/$/, "");

const steps = [
  {
    title: "Create an organisation",
    body: "Every API key, product and bill belongs to an organisation, not to you personally.",
  },
  {
    title: "Generate an API key",
    body: "From Console → API Keys. Shown once, hashed at rest, revoke it any time.",
  },
  {
    title: "Call the API",
    body: "Plain JSON over HTTPS, bearer-token auth, versioned at /v1 — no SDK required to start.",
  },
];

const quickstart = docsLink("/quickstart");

const next = [quickstart, docsLink("/api-reference"), docsLink("/concepts"), docsLink("/sdks")];

export default function DevelopersHome() {
  return (
    <>
      <section className="p-hero" data-nx-surface="light" aria-labelledby="hero-title">
        <div className="nx-container center">
          <p className="t-eyebrow">Build on NEXORA</p>
          {/* One phrase per line where it fits (wider than the product hero's 14ch), so the
              break never falls inside "Every NEXORA product." on a wide screen. */}
          <h1 className="t-display-2 mt-3 max-w-none" id="hero-title">
            <span className="inline-block">One API. One key.</span>{" "}
            <span className="inline-block">Every NEXORA product.</span>
          </h1>
          <p className="t-lead mt-6">
            The same registry that drives the website and console is available as JSON, behind a
            single organisation-scoped API key.
          </p>
          <div className="cta-row">
            <a className="btn btn-primary btn-lg btn-pill" href={quickstart.href}>
              Read the quickstart
            </a>
            <a className="btn btn-secondary btn-lg btn-pill" href={chromeConfig.consoleUrl}>
              Open Console
            </a>
          </div>
        </div>
        <div className="nx-container-text section-visual">
          <ListProductsRequest apiUrl={apiUrl} />
        </div>
      </section>

      <section className="section" data-nx-surface="grey" aria-labelledby="steps-title">
        <div className="nx-container">
          <div className="section-head center">
            <h2 className="t-headline" id="steps-title">
              Three steps to a first call
            </h2>
          </div>
          <ol className="steps is-cards">
            {steps.map((step) => (
              <li className="step" key={step.title}>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section" data-nx-surface="light" aria-labelledby="next-title">
        <div className="nx-container center">
          <div className="section-head center">
            <h2 className="t-headline" id="next-title">
              Where to go next
            </h2>
          </div>
          <div className="links-row justify-center">
            {next.map((link) => (
              <a className="link-more" href={link.href} key={link.href}>
                {link.label}
              </a>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
