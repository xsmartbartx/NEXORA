"use client";

import { cn } from "@nexora/ui";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { groupNavItems, type ShellNavItem } from "./nav";
import { NavIcon } from "./nav-icons";

function SidebarNav({
  navItems,
  current,
  onNavigate,
}: Readonly<{
  navItems: ShellNavItem[];
  current: string | null;
  onNavigate?: () => void;
}>) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-6">
      {groupNavItems(navItems).map(({ group, items }) => (
        <div key={group ?? ""}>
          {group ? (
            <p className="px-3 pb-1.5 text-xs font-medium text-muted-foreground">{group}</p>
          ) : null}
          <ul className="flex flex-col gap-0.5">
            {items.map((item) => {
              const active = item.href === current;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                      active
                        ? "bg-primary/10 text-link"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground",
                    )}
                  >
                    {item.icon ? (
                      <NavIcon name={item.icon} className="size-[18px] shrink-0" />
                    ) : null}
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** The nav down the left side, from `lg` up. Stays put under the header while the page scrolls. */
export function Sidebar({
  navItems,
  current,
}: Readonly<{
  navItems: ShellNavItem[];
  current: string | null;
}>) {
  return (
    <aside className="hidden w-60 shrink-0 border-r border-border lg:block">
      <div className="sticky top-14 max-h-[calc(100vh-3.5rem)] overflow-y-auto px-3 py-6">
        <SidebarNav navItems={navItems} current={current} />
      </div>
    </aside>
  );
}

/**
 * The same nav below `lg`, behind a menu button. A native modal dialog, so the browser keeps focus
 * inside it, closes it on Escape and returns focus to the button.
 */
export function SidebarMenu({
  navItems,
  current,
}: Readonly<{
  navItems: ShellNavItem[];
  current: string | null;
}>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  // Widening the window past `lg` shows the sidebar; a menu left open would sit on top of it.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 64rem)");
    const onChange = () => {
      if (wide.matches) dialog.current?.close();
    };
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-haspopup="dialog"
        aria-label="Open menu"
        className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-accent hover:text-foreground lg:hidden"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" aria-hidden>
          <path d="M4 7h16M4 12h16M4 17h16" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <dialog
        ref={dialog}
        aria-label="Menu"
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 text-foreground backdrop:bg-black/40"
      >
        {/* Everything beside the panel closes the menu. Keyboards have Escape and the button below. */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          className="absolute inset-0 cursor-default"
          onClick={close}
        />
        <div className="relative flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-border bg-background px-3 py-4">
          <button
            type="button"
            onClick={close}
            aria-label="Close menu"
            className="mb-4 flex size-9 items-center justify-center self-end rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              stroke="currentColor"
              aria-hidden
            >
              <path d="m6 6 12 12M18 6 6 18" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
          <SidebarNav navItems={navItems} current={current} onNavigate={close} />
        </div>
      </dialog>
    </>
  );
}
