import { createChromeConfig } from "@nexora/chrome";

/**
 * The chrome's hosts on Account: the NEXORA bar and footer around sign-in and sign-up, and the
 * apex host that scopes the theme cookie, so a choice made here holds on every NEXORA site.
 */
export const chromeConfig = createChromeConfig();
