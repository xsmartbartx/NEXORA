import { createChromeConfig } from "@nexora/chrome";
import { siteConfig } from "./site-config";

/**
 * The global bar and footer on the apex site itself: `apexUrl: ""` keeps the
 * site's own pages as relative links (client-side navigation, and correct on
 * preview hosts); the other hosts honour the same env vars the site already
 * reads elsewhere.
 */
export const chromeConfig = createChromeConfig({ brand: siteConfig.name, apexUrl: "" });
