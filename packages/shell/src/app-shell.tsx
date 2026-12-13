"use client";

import { ClerkNotConfiguredNotice, OrganizationSwitcher, UserButton } from "@nexora/auth/client";
import { isClerkConfigured } from "@nexora/auth/config";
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
}

/**
 * The one shell every authenticated NEXORA surface renders (§8.4):
 * wordmark, product switcher, nav, environment badge, theme switch, org
 * switcher, account menu. Identical component, different `appName`/`navItems` per app.
 */
export function AppShell({ appName, navItems, children }: AppShellProps) {
  const pathname = usePathname();
  const links = platformLinks();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <ClerkNotConfiguredNotice />
      <CommandPalette navItems={navItems} />
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur">
        <div className="flex h-16 items-center gap-4 px-6">
          <ProductSwitcher />

          <a href={links.website} className="flex items-center gap-2">
            <LogoMark className="h-6 w-6" />
            <span className="hidden text-base font-semibold tracking-tight sm:inline">NEXORA</span>
          </a>
          <span className="text-sm text-muted-foreground">{appName}</span>

          <nav className="ml-4 hidden min-w-0 items-center gap-1 overflow-x-auto xl:flex">
            {navItems.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground",
                    active ? "text-foreground" : "text-muted-foreground",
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
            <ThemeToggle />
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
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="shrink-0 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}
