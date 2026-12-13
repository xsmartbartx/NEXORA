import { createChromeConfig } from "@nexora/chrome";

/**
 * The global bar and footer on the status host. Status is not a top-level section of the bar
 * (the footer's "API status" and "System status" links lead here), so no section reads as
 * current. Each host honours the env var the apps already read for it.
 */
export const chromeConfig = createChromeConfig();
