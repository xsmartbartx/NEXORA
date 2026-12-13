"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Puts each code block in the docs column (`.docs-main pre`) in the tab order while it is wider
 * than the column and scrolls sideways, so the keyboard can scroll it in every browser (WCAG
 * 2.1.1; axe's scrollable-region-focusable), as TableScroll does for tables. A block that fits
 * is not a tab stop. Renders nothing; runs again after each client-side navigation.
 */
export function CodeScroll() {
  const pathname = usePathname();

  useEffect(() => {
    const blocks = Array.from(document.querySelectorAll<HTMLElement>(".docs-main pre"));
    const update = (block: HTMLElement) => {
      if (block.scrollWidth > block.clientWidth) block.setAttribute("tabindex", "0");
      else block.removeAttribute("tabindex");
    };
    blocks.forEach(update);
    // The column resizes with the viewport; the code changes width when the font loads.
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) update(entry.target as HTMLElement);
    });
    for (const block of blocks) observer.observe(block);
    return () => observer.disconnect();
  }, [pathname]);

  return null;
}
