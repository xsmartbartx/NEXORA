import type { ReactNode } from "react";
import {
  BarProvider,
  BarScrim,
  BarScrollState,
  MenuButton,
  MobileSheet,
  ProductsFlyout,
  SearchPanel,
} from "./bar-client";
import { ChromeLink } from "./link";
import type { ThemeChoice } from "./theme";
import { ThemeSwitch } from "./theme-switch";
import {
  defaultChromeConfig,
  getNavModel,
  getSearchIndex,
  type ChromeConfig,
  type SearchEntry,
} from "./nav";

const BAR_ID = "nx-topbar";
const SHEET_ID = "nx-sheet";

/** The wordmark: a drawn N plus the brand name, which is configuration. */
export function Wordmark({ brand, href }: { brand: string; href: string }) {
  return (
    <ChromeLink className="nx-wordmark" href={href}>
      <svg viewBox="0 0 118 18" role="img" aria-label={brand}>
        <path
          d="M2 16V2.5l9 13V2"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text
          x="22"
          y="14.2"
          fill="currentColor"
          fontSize="14.5"
          fontWeight="700"
          letterSpacing="2.2"
          textLength="94"
          lengthAdjust="spacingAndGlyphs"
        >
          {brand}
        </text>
      </svg>
    </ChromeLink>
  );
}

/**
 * The global NEXORA top bar: 48px, translucent, sticky, the same on the apex
 * site and (later) every product. Server-rendered; only the Products flyout,
 * search, the mobile sheet and the scroll state are client components.
 *
 * `localNav` is a slot for a product's own sub-nav (see `LocalNav`), rendered
 * directly under the bar so it can stick below it. `search` is the app's own
 * pages: inside an app the search lists them first (spec §7), then the
 * platform's entries.
 */
export function GlobalBar({
  config = defaultChromeConfig,
  localNav,
  search = [],
  themeFallback = "light",
}: {
  config?: ChromeConfig;
  localNav?: ReactNode;
  search?: SearchEntry[];
  /** What no saved theme choice means on this page: the head script's fallback (ADR-0020). */
  themeFallback?: ThemeChoice;
}) {
  const model = getNavModel(config);
  const wordmark = <Wordmark brand={model.brand} href={model.homeHref} />;

  return (
    <BarProvider>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="nx-topbar" id={BAR_ID}>
        <div className="nx-topbar__inner">
          {wordmark}
          <nav className="nx-nav" aria-label="Global">
            <ul className="nx-nav__list">
              <ProductsFlyout categories={model.categories} explore={model.explore} />
              {model.links.map((item) => (
                <li key={item.href}>
                  {/* Apex sections follow the path (BarScrollState); an app's own section is
                      current on every page, so it is marked here, in the server markup. */}
                  <ChromeLink
                    className="nx-nav__link"
                    href={item.href}
                    data-nx-match={item.match}
                    aria-current={item.current ? "page" : undefined}
                  >
                    {item.label}
                  </ChromeLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="nx-topbar__actions">
            <SearchPanel index={[...search, ...getSearchIndex(model)]} />
            <ThemeSwitch apexHost={config.apexHost} fallback={themeFallback} icons />
            <a className="nx-signin" href={model.signIn.href}>
              {model.signIn.label}
            </a>
            <a className="btn btn-primary nx-console" href={model.console.href}>
              {model.console.label}
            </a>
            <MenuButton sheetId={SHEET_ID} />
          </div>
        </div>
        <BarScrim />
      </header>
      <MobileSheet
        id={SHEET_ID}
        wordmark={wordmark}
        categories={model.categories}
        signIn={model.signIn}
        console={model.console}
        theme={<ThemeSwitch apexHost={config.apexHost} fallback={themeFallback} />}
        links={model.links.map((item) => (
          <li key={item.href}>
            <ChromeLink
              className="nx-sheet__link"
              href={item.href}
              aria-current={item.current ? "page" : undefined}
            >
              {item.label}
            </ChromeLink>
          </li>
        ))}
      />
      {localNav}
      <BarScrollState barId={BAR_ID} />
    </BarProvider>
  );
}
