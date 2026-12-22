"use client";

import { useEffect } from "react";
import { withCampaign } from "@/lib/campaign-links";

/**
 * Carries a campaign link's `utm_*` parameters on to Console and Account, so a
 * sign-up can be counted for the campaign (`@nexora/auth/campaign-source`).
 * They are held in this page's memory only, which outlives moves within the
 * site but not a reload: no cookie, no browser storage.
 */
export function CampaignLinks({ origins }: Readonly<{ origins: string[] }>) {
  const targets = origins.join(" ");

  useEffect(() => {
    const landing = window.location.search;
    const carry = (event: Event) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      const href = withCampaign(link.href, landing, targets.split(" "));
      if (href !== link.href) link.href = href;
    };
    // Before the browser follows the link, also in a new tab (middle click).
    document.addEventListener("click", carry, true);
    document.addEventListener("auxclick", carry, true);
    return () => {
      document.removeEventListener("click", carry, true);
      document.removeEventListener("auxclick", carry, true);
    };
  }, [targets]);

  return null;
}
