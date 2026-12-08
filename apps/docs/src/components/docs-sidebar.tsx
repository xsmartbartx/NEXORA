"use client";

import { isCurrentSection } from "@nexora/chrome/paths";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { docsNav } from "@/lib/nav";

/**
 * Every docs section beside the article, from 1024px up (below that the local
 * nav's "Sections" menu lists them). Side-nav items of the design language
 * (spec §11): the current one on the selected fill with the accent bar and
 * aria-current="page".
 */
export function DocsSidebar() {
  const pathname = usePathname();

  return (
    <nav className="docs-sidenav" aria-label="Docs sections">
      <ul className="docs-sidenav__list">
        {docsNav.map((item) => {
          const current = isCurrentSection(item.href, item.match ?? item.href, pathname);
          return (
            <li key={item.href}>
              <Link
                className="docs-sidenav__item"
                href={item.href}
                aria-current={current ? "page" : undefined}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
