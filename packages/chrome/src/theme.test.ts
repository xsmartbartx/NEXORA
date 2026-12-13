import { describe, expect, it } from "vitest";
import {
  readThemeChoice,
  resolveTheme,
  themeChoices,
  themeCookieDomain,
  themeCookies,
  type ThemeChoice,
} from "./theme";
import { appThemeScript, themeScript } from "./theme-script";

describe("readThemeChoice", () => {
  it("is Light with no cookie, or with a value that is not a choice", () => {
    expect(readThemeChoice("")).toBe("light");
    expect(readThemeChoice("other=1")).toBe("light");
    expect(readThemeChoice("nx-theme=sepia")).toBe("light");
    expect(readThemeChoice("nx-theme=")).toBe("light");
  });

  it("reads the choice wherever the cookie sits in the list", () => {
    expect(readThemeChoice("nx-theme=dark")).toBe("dark");
    expect(readThemeChoice("a=1; nx-theme=system; b=2")).toBe("system");
    expect(readThemeChoice("a=1;nx-theme=light")).toBe("light");
  });

  it("does not take another cookie whose name ends the same", () => {
    expect(readThemeChoice("old-nx-theme=dark")).toBe("light");
    expect(readThemeChoice("old-nx-theme=dark; nx-theme=system")).toBe("system");
  });
});

describe("readThemeChoice with a fallback", () => {
  it("is the fallback with no valid cookie, and the saved choice otherwise", () => {
    expect(readThemeChoice("", "system")).toBe("system");
    expect(readThemeChoice("nx-theme=sepia", "system")).toBe("system");
    expect(readThemeChoice("nx-theme=light", "system")).toBe("light");
    expect(readThemeChoice("nx-theme=dark", "system")).toBe("dark");
  });
});

describe("resolveTheme", () => {
  it("follows the device only for System", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });
});

describe("themeCookieDomain", () => {
  it("shares the cookie on the apex host and every subdomain of it", () => {
    expect(themeCookieDomain("onenexora.com", "onenexora.com")).toBe("onenexora.com");
    expect(themeCookieDomain("docs.onenexora.com", "onenexora.com")).toBe("onenexora.com");
    expect(themeCookieDomain("Developers.OneNexora.com", "onenexora.com")).toBe("onenexora.com");
  });

  it("is host-only anywhere else", () => {
    expect(themeCookieDomain("localhost", "onenexora.com")).toBeUndefined();
    expect(themeCookieDomain("notonenexora.com", "onenexora.com")).toBeUndefined();
    expect(themeCookieDomain("nexora-docs.example.dev", "onenexora.com")).toBeUndefined();
    expect(themeCookieDomain("docs.onenexora.com", undefined)).toBeUndefined();
  });

  it("never names localhost, an IP address or a bare name as a domain", () => {
    expect(themeCookieDomain("localhost", "localhost")).toBeUndefined();
    expect(themeCookieDomain("127.0.0.1", "127.0.0.1")).toBeUndefined();
    expect(themeCookieDomain("[::1]", "[::1]")).toBeUndefined();
  });
});

describe("themeCookies", () => {
  it("saves for a year on the apex domain, Secure on https, after clearing a host-only one", () => {
    expect(
      themeCookies("dark", { hostname: "docs.onenexora.com", protocol: "https:" }, "onenexora.com"),
    ).toEqual([
      "nx-theme=; Path=/; Max-Age=0",
      "nx-theme=dark; Path=/; Max-Age=31536000; SameSite=Lax; Domain=onenexora.com; Secure",
    ]);
  });

  it("is one host-only cookie on localhost over http", () => {
    expect(
      themeCookies("system", { hostname: "localhost", protocol: "http:" }, "onenexora.com"),
    ).toEqual(["nx-theme=system; Path=/; Max-Age=31536000; SameSite=Lax"]);
  });
});

/** Runs the head script against a minimal document and window, as a browser would on parse. */
function runScript({
  cookie = "",
  prefersDark = false,
  matchMedia = true,
  script = themeScript,
}: {
  cookie?: string | (() => string);
  prefersDark?: boolean;
  matchMedia?: boolean;
  script?: string;
}) {
  const attributes: Record<string, string> = {};
  const media = { matches: prefersDark, onChange: [] as (() => void)[] };
  const pageShow: ((event: { persisted: boolean }) => void)[] = [];
  const document = {
    get cookie() {
      return typeof cookie === "function" ? cookie() : cookie;
    },
    documentElement: {
      setAttribute: (name: string, value: string) => {
        attributes[name] = value;
      },
    },
  };
  const window = {
    matchMedia: matchMedia
      ? () => ({
          get matches() {
            return media.matches;
          },
          addEventListener: (_type: string, listener: () => void) => media.onChange.push(listener),
        })
      : undefined,
    addEventListener: (_type: string, listener: (event: { persisted: boolean }) => void) =>
      pageShow.push(listener),
  };
  new Function("document", "window", script)(document, window);
  return {
    theme: () => attributes["data-nx-theme"],
    setCookie: (value: string) => {
      cookie = value;
    },
    deviceSwitches: (dark: boolean) => {
      media.matches = dark;
      for (const listener of media.onChange) listener();
    },
    restoreFromCache: () => {
      for (const listener of pageShow) listener({ persisted: true });
    },
  };
}

describe("the head script", () => {
  it("sets the same theme as theme.ts for every choice and device", () => {
    for (const choice of themeChoices) {
      for (const prefersDark of [false, true]) {
        const page = runScript({ cookie: `a=1; nx-theme=${choice}`, prefersDark });
        expect(page.theme()).toBe(resolveTheme(choice, prefersDark));
      }
    }
    expect(runScript({ prefersDark: true }).theme()).toBe("light");
  });

  it("follows the device live while the choice is System, and only then", () => {
    const system = runScript({ cookie: "nx-theme=system" });
    system.deviceSwitches(true);
    expect(system.theme()).toBe("dark");
    system.deviceSwitches(false);
    expect(system.theme()).toBe("light");

    for (const fixed of ["light", "dark"] as ThemeChoice[]) {
      const page = runScript({ cookie: `nx-theme=${fixed}` });
      page.deviceSwitches(true);
      page.deviceSwitches(false);
      expect(page.theme()).toBe(fixed);
    }
  });

  it("takes a choice made elsewhere when the page comes back from the back/forward cache", () => {
    const page = runScript({ cookie: "nx-theme=light" });
    page.setCookie("nx-theme=dark");
    page.restoreFromCache();
    expect(page.theme()).toBe("dark");
  });

  it("falls back to Light when cookies cannot be read, and works without matchMedia", () => {
    const blocked = runScript({
      cookie: () => {
        throw new Error("SecurityError");
      },
    });
    expect(blocked.theme()).toBe("light");
    expect(runScript({ cookie: "nx-theme=system", matchMedia: false }).theme()).toBe("light");
    expect(runScript({ cookie: "nx-theme=dark", matchMedia: false }).theme()).toBe("dark");
  });
});

describe("the signed-in apps' head script", () => {
  const script = appThemeScript;

  it("follows the device with no saved choice, live, as the apps did before the switch", () => {
    expect(runScript({ script, prefersDark: true }).theme()).toBe("dark");
    expect(runScript({ script, prefersDark: false }).theme()).toBe("light");
    const page = runScript({ script });
    page.deviceSwitches(true);
    expect(page.theme()).toBe("dark");
  });

  it("takes a choice saved on any NEXORA host, as theme.ts does", () => {
    for (const choice of themeChoices) {
      for (const prefersDark of [false, true]) {
        const page = runScript({ script, cookie: `nx-theme=${choice}`, prefersDark });
        expect(page.theme()).toBe(
          resolveTheme(readThemeChoice(`nx-theme=${choice}`, "system"), prefersDark),
        );
      }
    }
  });

  it("follows the device when cookies cannot be read", () => {
    const blocked = runScript({
      script,
      prefersDark: true,
      cookie: () => {
        throw new Error("SecurityError");
      },
    });
    expect(blocked.theme()).toBe("dark");
  });
});
