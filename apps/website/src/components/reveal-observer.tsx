"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Scroll-in reveal for marketing visuals (`.reveal`). Visuals render visible,
 * so nothing is hidden without JavaScript or for a visual already on screen;
 * after each navigation this marks the ones still below the fold as pending
 * and lets each in once, when it scrolls into view. The motion tokens zero
 * the distance and duration under prefers-reduced-motion.
 */
export function RevealObserver() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const pending = Array.from(document.querySelectorAll<HTMLElement>(".reveal")).filter(
      (element) => element.getBoundingClientRect().top > window.innerHeight,
    );
    if (pending.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.remove("is-pending");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    for (const element of pending) {
      element.classList.add("is-pending");
      observer.observe(element);
    }

    // Printing shows every visual, scrolled into view or not.
    const showAll = () => pending.forEach((element) => element.classList.remove("is-pending"));
    window.addEventListener("beforeprint", showAll);
    return () => {
      observer.disconnect();
      window.removeEventListener("beforeprint", showAll);
      showAll();
    };
  }, [pathname]);

  return null;
}
