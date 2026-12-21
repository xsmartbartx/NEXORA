import { Card } from "@nexora/ui";

const neurawallUrl = process.env.NEXT_PUBLIC_NEURAWALL_URL ?? "https://neurawall.onenexora.com";
const codereviewerUrl =
  process.env.NEXT_PUBLIC_CODEREVIEWER_URL ?? "https://codereviewer.onenexora.com";

/**
 * Every product is billed above; nothing bills itself any more. Two kinds of
 * product cannot be reached from here and need a link instead: self-hosted
 * ones (NeuraWall, Prism), which pull their plan with an API key, and
 * CodeReviewer, whose plan applies to the GitHub accounts linked to the
 * organisation (ADR-0015). An unlinked installation or account is on its
 * product's free plan.
 */
export function IndependentProducts() {
  return (
    <div>
      <h2 className="text-base font-semibold">Linking products</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A plan bought above reaches these products once they are linked to this organisation.
        Unlinked, they run on their free plan.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Card>
          <h3 className="font-semibold">NeuraWall</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Link an installation with an API key from API Keys that allows linking NeuraWall.
          </p>
          <a href={neurawallUrl} className="mt-3 inline-block text-sm text-link hover:underline">
            Open NeuraWall &rarr;
          </a>
        </Card>
        <Card>
          <h3 className="font-semibold">Prism</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Link an instance with an API key from API Keys that allows linking Prism. The plan
            applies per instance.
          </p>
        </Card>
        <Card>
          <h3 className="font-semibold">CodeReviewer</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Sign in with your NEXORA account and link a GitHub account from CodeReviewer&rsquo;s
            Billing page; the plan bought above applies to it.
          </p>
          <a
            href={`${codereviewerUrl}/dashboard`}
            className="mt-3 inline-block text-sm text-link hover:underline"
          >
            Open CodeReviewer &rarr;
          </a>
        </Card>
      </div>
    </div>
  );
}
