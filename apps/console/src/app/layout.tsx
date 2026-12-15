import type { Metadata } from "next";
import "./globals.css";
import { AppClerkProvider } from "@nexora/auth/client";
import { isAdmin } from "@nexora/auth/server";
import { ThemeScript } from "@nexora/chrome";
import { inter, interExtended } from "@nexora/chrome/fonts";
import { AppShell } from "@nexora/shell";
import { ConsoleFooter } from "@/components/console-footer";

export const metadata: Metadata = {
  title: {
    default: "Console — NEXORA",
    template: "%s — NEXORA Console",
  },
  description: "The authenticated control plane for your NEXORA organisation.",
};

const navItems = [
  { label: "Overview", href: "/" },
  { label: "Products", href: "/products" },
  { label: "Organisation", href: "/organisation" },
  { label: "API Keys", href: "/api-keys" },
  { label: "Usage", href: "/usage" },
  { label: "Security", href: "/security" },
  { label: "Analytics", href: "/analytics" },
  { label: "Growth", href: "/growth" },
  { label: "Billing", href: "/billing" },
];

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Staff-only, so it's appended rather than listed statically — a
  // customer never sees a link to a surface they'd get a 404 from anyway
  // (see `requireAdmin`'s comment), and the check here is the cheap,
  // non-throwing one built for exactly this.
  const admin = await isAdmin();
  const items = admin
    ? [
        ...navItems,
        { label: "Control Center", href: "/admin/control-center" },
        { label: "Admin", href: "/admin" },
      ]
    : navItems;

  return (
    <html
      lang="en"
      className={`h-full ${inter.variable} ${interExtended.variable}`}
      // ThemeScript sets data-nx-theme on <html> before React hydrates (ADR-0019).
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-full">
        <AppClerkProvider>
          <AppShell
            appName="Console"
            navItems={items}
            footer={<ConsoleFooter />}
            themeFallback="light"
          >
            {children}
          </AppShell>
        </AppClerkProvider>
      </body>
    </html>
  );
}
