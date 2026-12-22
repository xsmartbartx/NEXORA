import type { Metadata } from "next";
import { GoogleAnalytics } from "@next/third-parties/google";
import Link from "next/link";
import { GlobalBar, GlobalFooter, ThemeScript } from "@nexora/chrome";
import "./globals.css";
import { inter, interExtended } from "@nexora/chrome/fonts";
import { CampaignLinks } from "@/components/campaign-links";
import { JsonLd } from "@/components/json-ld";
import { RevealObserver } from "@/components/reveal-observer";
import { chromeConfig } from "@/lib/chrome-config";
import { siteConfig } from "@/lib/site-config";

// Unset locally/in preview builds — GoogleAnalytics is only rendered when
// a real measurement ID is baked in at build time, same optional-unless-
// configured pattern NEXT_PUBLIC_SENTRY_DSN already uses in this file's
// neighboring apps.
const gaMeasurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

const description =
  "Production software infrastructure for modern AI-powered applications — one account, one console, one API surface and one operational backbone underneath every NEXORA product.";

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.siteUrl),
  title: {
    default: "NEXORA — Build. Secure. Operate.",
    template: "%s — NEXORA",
  },
  description,
  // "./" is the page's own path without its query, so links with campaign labels count as one page.
  alternates: { canonical: "./" },
  // No title or description: each page then shares its own ones, not the home page's.
  openGraph: { type: "website", siteName: siteConfig.name, url: "./" },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${interExtended.variable}`}
      // ThemeScript sets data-nx-theme on <html> before React hydrates (ADR-0019).
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      <body className="flex min-h-dvh flex-col">
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "Organization",
            name: siteConfig.name,
            url: siteConfig.siteUrl,
            email: siteConfig.contactEmail,
          }}
        />
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: siteConfig.name,
            url: siteConfig.siteUrl,
          }}
        />
        <GlobalBar config={chromeConfig} />
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
        <GlobalFooter
          config={chromeConfig}
          notice={
            <>
              <Link href="/legal/terms">Terms</Link> and <Link href="/legal/privacy">Privacy</Link>{" "}
              are drafts, not yet reviewed by a lawyer.
            </>
          }
        />
        <RevealObserver />
        <CampaignLinks origins={[chromeConfig.consoleUrl, chromeConfig.accountUrl]} />
      </body>
      {gaMeasurementId ? <GoogleAnalytics gaId={gaMeasurementId} /> : null}
    </html>
  );
}
