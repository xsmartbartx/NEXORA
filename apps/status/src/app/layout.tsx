import type { Metadata } from "next";
import { GlobalBar, GlobalFooter, LocalNav, ThemeScript } from "@nexora/chrome";
import "./globals.css";
import { inter, interExtended } from "@nexora/chrome/fonts";
import { chromeConfig } from "@/lib/chrome-config";

export const metadata: Metadata = {
  title: {
    default: "Status — NEXORA",
    template: "%s — NEXORA Status",
  },
  description: "Live status of every NEXORA platform surface.",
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
          localNav={<LocalNav label="Status" name="Status" href="/" sections={[]} />}
        />
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
        <GlobalFooter config={chromeConfig} />
      </body>
    </html>
  );
}
