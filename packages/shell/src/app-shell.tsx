"use client";

import { ClerkNotConfiguredNotice, OrganizationSwitcher, UserButton } from "@nexora/auth/client";
import { isClerkConfigured } from "@nexora/auth/config";
import type { ThemeChoice } from "@nexora/chrome/theme";
import { cn, LogoMark } from "@nexora/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CommandPalette, COMMAND_PALETTE_OPEN_EVENT } from "./command-palette";
import { EnvironmentBadge } from "./environment-badge";
import { ProductSwitcher } from "./product-switcher";
import { platformLinks } from "./platform-links";
import { ThemeToggle } from "./theme-toggle";

export interface ShellNavItem {
  label: string;
  href: string;
}

export interface AppShellProps {
  /** Shown next to the wordmark, e.g. "Console" or "Account". */
  appName: string;
  navItems: ShellNavItem[];
  children: React.ReactNode;
  /** Rendered under the page, e.g. the app's footer. The theme switch is always in the header (ADR-0020). */
  footer?: React.ReactNode;
  /**
   * What no saved theme choice means in this app: the fallback its head script was built with.
   * System in the apps on `@nexora/ui` (default), Light in Console, which follows the sites (ADR-0019).
   */
  themeFallback?: ThemeChoice;
}

/** A nav item is current on its own path and below it ("/usage" on "/usage/events"). */
function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The one shell every authenticated NEXORA surface renders (§8.4):
 * wordmark, product switcher, nav, environment badge, theme switch, org
 * switcher, account menu. Identical component, different `appName`/`navItems` per app.
 */
export function AppShell({
  appName,
  navItems,
  children,
  footer,
  themeFallback = "system",
}: AppShellProps) {
  const pathname = usePathname();
  const links = platformLinks();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <ClerkNotConfiguredNotice />
      <CommandPalette navItems={navItems} />
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-xl backdrop-saturate-150">
        <div className="flex h-14 items-center gap-4 px-6">
          <ProductSwitcher />

          <a href={links.website} className="flex items-center gap-2">
            <LogoMark className="h-6 w-6" />
            <span className="hidden text-base font-semibold tracking-tight sm:inline">NEXORA</span>
          </a>
          <span className="text-sm text-muted-foreground">{appName}</span>

          <nav className="ml-4 hidden min-w-0 items-center gap-1 overflow-x-auto xl:flex">
            {navItems.map((item) => {
              const active = isCurrent(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors hover:bg-accent hover:text-accent-foreground",
                    active ? "bg-accent text-foreground" : "text-muted-foreground",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event(COMMAND_PALETTE_OPEN_EVENT))}
              className="hidden items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground sm:flex"
              aria-label="Open command palette"
            >
              Search
              <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">
                ⌘K
              </kbd>
            </button>
            <EnvironmentBadge />
            <ThemeToggle fallback={themeFallback} />
            {isClerkConfigured() ? (
              <>
                <OrganizationSwitcher hidePersonal={false} />
                <UserButton />
              </>
            ) : (
              <div
                className="h-8 w-8 rounded-full bg-muted"
                title="Identity provider not configured"
              />
            )}
          </div>
        </div>

        <nav className="flex items-center gap-1 overflow-x-auto border-t border-border px-6 py-2 xl:hidden">
          {navItems.map((item) => {
            const active = isCurrent(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium hover:bg-accent hover:text-foreground",
                  active ? "bg-accent text-foreground" : "text-muted-foreground",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
      {footer}
    </div>
  );
}
