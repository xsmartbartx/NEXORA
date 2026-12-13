import type { Metadata } from "next";
import { GlobalBar, GlobalFooter, LocalNav, ThemeScript } from "@nexora/chrome";
import "./globals.css";
import { inter, interExtended } from "@nexora/chrome/fonts";
import { chromeConfig } from "@/lib/chrome-config";
import { developersNav, developersSearch } from "@/lib/nav";

export const metadata: Metadata = {
  title: "NEXORA for Developers",
  description: "What you can build on NEXORA, and where to start.",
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
          search={developersSearch}
          localNav={
            <LocalNav
              label="Developers"
              name="Developers"
              href="/"
              sections={developersNav}
              open={{ label: "Open Console", href: chromeConfig.consoleUrl }}
            />
          }
        />
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
        <GlobalFooter config={chromeConfig} />
      </body>
    </html>
  );
}
