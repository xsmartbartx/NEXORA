import { createChromeConfig } from "@nexora/chrome";

/**
 * The global bar and footer on the docs host. Docs is not the apex, so `apexUrl`
 * stays absolute (product pages, Pricing and the rest live on onenexora.com),
 * and `section: "docs"` makes Docs the bar's current section on every page.
 * Each host honours the env var the apps already read for it.
 */
export const chromeConfig = createChromeConfig({ section: "docs" });
