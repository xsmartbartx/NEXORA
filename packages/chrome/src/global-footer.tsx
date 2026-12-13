import type { ReactNode } from "react";
import { FooterColumnToggle } from "./bar-client";
import { ChromeLink } from "./link";
import { defaultChromeConfig, getNavModel, type ChromeConfig, type NavLink } from "./nav";
import type { ThemeChoice } from "./theme";
import { ThemeSwitch } from "./theme-switch";

function LinkList({ links }: { links: NavLink[] }) {
  return (
    <ul className="nx-footer__list">
      {links.map((link) => (
        <li key={link.href}>
          <ChromeLink href={link.href}>{link.label}</ChromeLink>
        </li>
      ))}
    </ul>
  );
}

/**
 * The global footer, on the grey surface: optional footnotes, link columns
 * (Products from the registry by category, Platform, Resources, Company,
 * Legal), and a bottom row with the copyright, `notice`, the theme switch
 * (Light, Dark, System; ADR-0019) and a status link. Below 640px the columns
 * become disclosure buttons and the bottom row stacks.
 */
export function GlobalFooter({
  config = defaultChromeConfig,
  notes,
  notice,
  themeFallback = "light",
}: {
  config?: ChromeConfig;
  /** Numbered footnotes for claims on the page. */
  notes?: ReactNode;
  /** A short line in the bottom row, e.g. the draft status of the legal pages. */
  notice?: ReactNode;
  /** What no saved theme choice means on this page: the head script's fallback (ADR-0020). */
  themeFallback?: ThemeChoice;
}) {
  const model = getNavModel(config);
  const year = new Date().getFullYear();

  return (
    <footer className="nx-footer" data-nx-surface="grey">
      <div className="nx-footer__inner">
        {notes ? (
          <div className="nx-footer__notes">
            <h2 className="visually-hidden">Footnotes</h2>
            {notes}
          </div>
        ) : null}
        <div className="nx-footer__cols">
          {model.footer.map((column) => (
            <div className="nx-footer__col" key={column.id}>
              <FooterColumnToggle title={column.title} bodyId={`nx-footer-${column.id}`}>
                {column.groups ? (
                  <div className="nx-footer__prod">
                    {column.groups.map((group) => (
                      <div key={group.title}>
                        <h3 className="nx-footer__sub">{group.title}</h3>
                        <LinkList links={group.links} />
                      </div>
                    ))}
                  </div>
                ) : null}
                {column.links ? <LinkList links={column.links} /> : null}
              </FooterColumnToggle>
            </div>
          ))}
        </div>
        <div className="nx-footer__bottom">
          <p>
            &copy; {year} {model.brand}. All rights reserved.
          </p>
          {notice ? <p className="nx-footer__notice">{notice}</p> : null}
          <span className="spacer" />
          <ThemeSwitch apexHost={config.apexHost} fallback={themeFallback} />
          <a className="status-pill" href={model.status.href}>
            <span className="status-pill__dot" aria-hidden="true" />
            {model.status.label}
          </a>
        </div>
      </div>
    </footer>
  );
}
