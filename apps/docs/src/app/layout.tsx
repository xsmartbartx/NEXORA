import type { Metadata } from "next";
import { GlobalBar, GlobalFooter, LocalNav, ThemeScript } from "@nexora/chrome";
import "./globals.css";
import { inter, interExtended } from "@nexora/chrome/fonts";
import { CodeScroll } from "@/components/code-scroll";
import { DocsSidebar } from "@/components/docs-sidebar";
import { chromeConfig } from "@/lib/chrome-config";
import { docsNav, docsPrimaryNav, docsSearch } from "@/lib/nav";

export const metadata: Metadata = {
  title: {
    default: "NEXORA Docs",
    template: "%s — NEXORA Docs",
  },
  description: "Documentation for building on the NEXORA platform.",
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
        <GlobalBar
          config={chromeConfig}
          search={docsSearch}
          localNav={
            <LocalNav
              label="Docs"
              name="Docs"
              href="/"
              sections={docsPrimaryNav}
              menu={docsNav}
              open={{ label: "Open Console", href: chromeConfig.consoleUrl }}
            />
          }
        />
        <div className="docs-layout">
          <DocsSidebar />
          <main id="main" className="docs-main">
            {children}
          </main>
          <CodeScroll />
        </div>
        <GlobalFooter config={chromeConfig} />
      </body>
    </html>
  );
}
