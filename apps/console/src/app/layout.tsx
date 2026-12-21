import type { Metadata } from "next";
import "./globals.css";
import { AppClerkProvider } from "@nexora/auth/client";
import { isAdmin } from "@nexora/auth/server";
import { ThemeScript } from "@nexora/chrome";
import { inter, interExtended } from "@nexora/chrome/fonts";
import { AppShell, type ShellNavItem } from "@nexora/shell";
import { ConsoleFooter } from "@/components/console-footer";

export const metadata: Metadata = {
  title: {
    default: "Console — NEXORA",
    template: "%s — NEXORA Console",
  },
  description: "The authenticated control plane for your NEXORA organisation.",
};

const navItems: ShellNavItem[] = [
  { label: "Overview", href: "/", icon: "overview" },
  { label: "Products", href: "/products", icon: "products" },
  { label: "Growth", href: "/growth", icon: "growth" },
  { label: "Usage", href: "/usage", icon: "usage", group: "Insights" },
  { label: "Analytics", href: "/analytics", icon: "analytics", group: "Insights" },
  { label: "Organisation", href: "/organisation", icon: "organisation", group: "Settings" },
  { label: "API Keys", href: "/api-keys", icon: "keys", group: "Settings" },
  { label: "Security", href: "/security", icon: "security", group: "Settings" },
  { label: "Billing", href: "/billing", icon: "billing", group: "Settings" },
];

const staffItems: ShellNavItem[] = [
  { label: "Control Center", href: "/admin/control-center", icon: "control", group: "Staff" },
  { label: "Admin", href: "/admin", icon: "admin", group: "Staff" },
];

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Staff-only, so it's appended rather than listed statically — a
  // customer never sees a link to a surface they'd get a 404 from anyway
  // (see `requireAdmin`'s comment), and the check here is the cheap,
  // non-throwing one built for exactly this.
  const admin = await isAdmin();
  const items = admin ? [...navItems, ...staffItems] : navItems;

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
            layout="sidebar"
          >
            {children}
          </AppShell>
        </AppClerkProvider>
      </body>
    </html>
  );
}
