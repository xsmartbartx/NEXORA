import { createChromeConfig } from "@nexora/chrome";

/**
 * The chrome's hosts on the console: the apex host scopes the theme cookie, so a Light, Dark or
 * System choice made here applies on every NEXORA site, and the footer links come from it too.
 */
export const chromeConfig = createChromeConfig();
