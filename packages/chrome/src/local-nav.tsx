import { LocalNavSections } from "./bar-client";
import { ChromeLink } from "./link";
import type { NavLink } from "./nav";

/**
 * A product's local nav: sticky under the top bar (52px), the product name on
 * the left, section links (a "Sections" disclosure below 1024px) and an
 * "Open <product>" pill that opens the app in the same tab.
 *
 * A link with a `match` path reads as current (`aria-current`) while the page is
 * at that path or below it, as in the top bar.
 */
export function LocalNav({
  name,
  href,
  sections,
  menu = sections,
  open,
  label = "Product",
}: {
  name: string;
  /** Where the product name links: the top of the product page. */
  href: string;
  /** The section links shown in the bar from 1024px up. */
  sections: NavLink[];
  /** What the "Sections" disclosure lists below 1024px, when it is more than `sections`. */
  menu?: NavLink[];
  open?: NavLink;
  /** Accessible name of the navigation landmark. */
  label?: string;
}) {
  const list = (links: NavLink[], className?: string) => (
    <ul className={className}>
      {links.map((link) => (
        <li key={link.href}>
          <ChromeLink href={link.href} data-nx-match={link.match}>
            {link.label}
          </ChromeLink>
        </li>
      ))}
    </ul>
  );
  return (
    <nav className="nx-localnav" data-nx-localnav="" aria-label={label}>
      <div className="nx-localnav__inner">
        <ChromeLink className="nx-localnav__name" href={href}>
          {name}
        </ChromeLink>
        {sections.length > 0 || menu.length > 0 ? (
          <nav aria-label="Sections">
            {list(sections, "nx-localnav__links")}
            <LocalNavSections>{list(menu)}</LocalNavSections>
          </nav>
        ) : null}
        {open ? (
          <a className="btn btn-primary btn-pill nx-localnav__open" href={open.href}>
            {open.label}
          </a>
        ) : null}
      </div>
    </nav>
  );
}
