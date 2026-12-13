import type { Metadata } from "next";
import "./globals.css";
import { ThemeScript } from "@nexora/chrome/theme-script";
import { AppClerkProvider } from "@nexora/auth/client";

export const metadata: Metadata = {
  title: {
    default: "Account — NEXORA",
    template: "%s — NEXORA Account",
  },
  description: "Profile, security and organisations for your NEXORA account.",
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
