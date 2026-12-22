"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@nexora/ui";

const TABS: [label: string, href: string][] = [
  ["Overview", "/growth"],
  ["Campaigns", "/growth/campaigns"],
  ["Content", "/growth/content"],
  ["Approvals", "/growth/approvals"],
  ["Leads", "/growth/leads"],
  ["Analytics", "/growth/analytics"],
  ["Reports", "/growth/reports"],
  ["Experiments", "/growth/experiments"],
  ["Products", "/growth/products"],
  ["Customers", "/growth/customer-intelligence"],
  ["Product fit", "/growth/product-fit"],
  ["Strategy", "/growth/strategy"],
  ["Integrations", "/growth/integrations"],
];

export function GrowthNav() {
  const pathname = usePathname();
  return (
    <nav
      className="flex overflow-x-auto border-b border-border sm:flex-wrap"
      aria-label="Growth sections"
    >
      {TABS.map(([label, href]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === pathname ? "page" : undefined}
          className={cn(
            "shrink-0 border-b-2 px-3 py-2 text-sm transition-colors",
            href === pathname
              ? "border-primary font-medium text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
