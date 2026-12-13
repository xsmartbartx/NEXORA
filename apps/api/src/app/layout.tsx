import type { Metadata } from "next";
import "./globals.css";
import { appThemeScript } from "@nexora/chrome/theme-script";

export const metadata: Metadata = {
  title: "NEXORA API",
  description: "The NEXORA public API.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* The visitor's Light / Dark / System choice, before the first paint (ADR-0019). */}
        <script dangerouslySetInnerHTML={{ __html: appThemeScript }} />
      </head>
      <body className="flex min-h-full flex-col bg-background text-foreground">{children}</body>
    </html>
  );
}
