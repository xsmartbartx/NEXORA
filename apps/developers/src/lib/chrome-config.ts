import { createChromeConfig } from "@nexora/chrome";

/**
 * The global bar and footer on the developers host. Like the docs, this is not
 * the apex, so `apexUrl` stays absolute, and `section: "developers"` makes
 * Developers the bar's current section. Each host honours the env var the
 * apps already read for it.
 */
export const chromeConfig = createChromeConfig({ section: "developers" });
