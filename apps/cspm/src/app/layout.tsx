import type { Metadata } from "next";
import "./globals.css";
import { ThemeScript } from "@nexora/chrome/theme-script";
import { AppClerkProvider } from "@nexora/auth/client";

export const metadata: Metadata = {
  title: {
    default: "CSPM — NEXORA",
    template: "%s — CSPM",
  },
  description: "Paste your cloud config, get real findings back.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <ThemeScript fallback="system" />
      </head>
      <body className="min-h-full bg-background text-foreground">
        <AppClerkProvider>{children}</AppClerkProvider>
      </body>
    </html>
  );
}
