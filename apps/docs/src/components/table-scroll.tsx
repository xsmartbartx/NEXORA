"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A table in its own frame, which scrolls sideways when the table is wider than the column, so
 * the page never does (spec §5). The frame is a region named `label`; while the table overflows it
 * is also in the tab order, so the keyboard can scroll it in every browser (Chromium and Firefox
 * focus such a scroller on their own, Safari does not).
 */
export function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const update = () => {
      if (frame.scrollWidth > frame.clientWidth) frame.setAttribute("tabindex", "0");
      else frame.removeAttribute("tabindex");
    };
    update();
    // The frame resizes with the viewport; the table also changes width when the font loads.
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    if (frame.firstElementChild) observer.observe(frame.firstElementChild);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={frameRef} className="table-scroll" role="region" aria-label={label}>
      {children}
    </div>
  );
}
