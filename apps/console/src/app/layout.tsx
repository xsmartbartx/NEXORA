import type { Metadata } from "next";
import "./globals.css";
import { appThemeScript } from "@nexora/chrome/theme-script";
import { AppClerkProvider } from "@nexora/auth/client";
import { isAdmin } from "@nexora/auth/server";
import { AppShell } from "@nexora/shell";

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
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* The visitor's Light / Dark / System choice, before the first paint (ADR-0019). */}
        <script dangerouslySetInnerHTML={{ __html: appThemeScript }} />
      </head>
      <body className="min-h-full">
        <AppClerkProvider>
          <AppShell appName="Console" navItems={items}>
            {children}
          </AppShell>
        </AppClerkProvider>
      </body>
    </html>
  );
}
