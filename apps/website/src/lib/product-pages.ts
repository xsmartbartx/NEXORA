import type { IconName } from "@nexora/chrome";
import type { SvgArt } from "@/components/art/svg-art";
import type { FaqEntry } from "@/components/faq";
import {
  vigiloHeaders,
  vigiloReportCard,
  vigiloSecrets,
  vigiloStepFix,
  vigiloStepScan,
  vigiloStepUrl,
  vigiloTls,
} from "@/components/art/vigilo-art";

/**
 * Optional per-product copy for the product page template (design spec §10)
 * that the registry does not hold: the hero promise, feature bands, how it
 * works, what the product inherits from the platform, and an FAQ. The page
 * renders each band only when its content is here, and falls back to the
 * registry-only layout otherwise.
 *
 * Every line must be real and verifiable. Only Vigilo has copy today: the
 * owner-approved preview's text, which restates its registry description and
 * capabilities. The other products need copy from their owners (ADR-0018).
 */
export interface ProductPageContent {
  /** The hero headline: the promise, not the name. */
  promise?: string;
  features?: { eyebrow: string; title: string; body: string; visual?: SvgArt }[];
  steps?: { lead: string; items: { title: string; body: string; art?: SvgArt }[] };
  platform?: {
    title: string;
    lead: string;
    /** `listed`: in place today (a success badge); otherwise "Not yet". */
    items: { icon: IconName; title: string; listed: boolean; body: string }[];
  };
  faq?: FaqEntry[];
}

const productPages: Record<string, ProductPageContent> = {
  vigilo: {
    promise: "See what your site shows the world.",
    features: [
      {
        eyebrow: "Security header scanning",
        title: "Missing headers, found in one pass.",
        body: "Vigilo checks a live URL's public surface for missing or misconfigured security headers. Each one it flags comes with the header to send and where it belongs.",
        visual: vigiloHeaders,
      },
      {
        eyebrow: "TLS configuration checks",
        title: "Old protocols, flagged.",
        body: "Vigilo flags weak or outdated TLS configuration on the scanned target, so the fix is a config change rather than a surprise.",
        visual: vigiloTls,
      },
      {
        eyebrow: "Exposed secret detection",
        title: "Secrets left in public, caught.",
        body: "Vigilo flags secrets inadvertently exposed on the target's public surface, alongside its GDPR and legal-link presence checks.",
        visual: vigiloSecrets,
      },
      {
        eyebrow: "Scored remediation report",
        title: "A score, and the fix for each finding.",
        body: "Every scan returns a scored report with concrete, copy-pasteable remediation steps. Share it with whoever owns the fix.",
        visual: vigiloReportCard,
      },
    ],
    steps: {
      lead: "Three steps from a URL to a list of fixes.",
      items: [
        {
          title: "Enter a URL",
          body: "The public address of any live web app.",
          art: vigiloStepUrl,
        },
        {
          title: "Vigilo scans",
          body: "Passive, non-intrusive checks: headers, TLS, exposed secrets, GDPR and legal links.",
          art: vigiloStepScan,
        },
        {
          title: "Fix what it finds",
          body: "A scored report with remediation steps you can copy straight into your config.",
          art: vigiloStepFix,
        },
      ],
    },
    platform: {
      title: "Where Vigilo stands on the NEXORA Core.",
      lead: "Vigilo is independently built and hosted today. This is what it inherits from the platform, and what it does not yet.",
      items: [
        {
          icon: "user",
          title: "NEXORA account",
          listed: false,
          body: "Vigilo is not yet on Core identity or entitlements, so it does not use the NEXORA account sign-in yet.",
        },
        {
          icon: "key",
          title: "API keys",
          listed: false,
          body: "Organisation API keys are a Core service.",
        },
        {
          icon: "pulse",
          title: "Status",
          listed: true,
          body: "The product registry lists a health endpoint for Vigilo, so it can report alongside the rest of the platform.",
        },
      ],
    },
    faq: [
      {
        question: "What does Vigilo check?",
        answer:
          "Security headers, TLS configuration, exposed secrets, and GDPR and legal-link presence on a live web app's public surface.",
      },
      {
        question: "Is the free scan intrusive?",
        answer:
          "No. The free checks are passive and non-intrusive: the kind anyone can run against a public URL.",
      },
      {
        question: "What unlocks deeper checks?",
        answer:
          "Active-tier probing, such as endpoint enumeration and further compliance checks, unlocks once you verify ownership of the target.",
      },
      {
        question: "What do I get back?",
        answer: "A scored report with concrete, copy-pasteable remediation steps for each finding.",
      },
      {
        question: "Can I sign in with my NEXORA account?",
        answer:
          "Not yet. Vigilo is independently built and hosted and is not yet on Core identity or entitlements, which is why it is listed as beta.",
      },
    ],
  },
};

export function getProductPageContent(slug: string): ProductPageContent {
  return productPages[slug] ?? {};
}
