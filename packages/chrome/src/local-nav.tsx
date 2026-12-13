import { LocalNavSections } from "./bar-client";
import { ChromeLink } from "./link";
import type { NavLink } from "./nav";

/**
 * A product's local nav: sticky under the top bar (52px), the product name on
 * the left, section links (a "Sections" disclosure below 1024px) and an
 * "Open <product>" pill that opens the app in the same tab.
 */
export function LocalNav({
  name,
  href,
  sections,
  open,
}: {
  name: string;
  /** Where the product name links: the top of the product page. */
  href: string;
  sections: NavLink[];
  open?: NavLink;
}) {
  const list = (className?: string) => (
    <ul className={className}>
      {sections.map((section) => (
        <li key={section.href}>
          <ChromeLink href={section.href}>{section.label}</ChromeLink>
        </li>
      ))}
    </ul>
  );
  return (
    <nav className="nx-localnav" data-nx-localnav="" aria-label="Product">
      <div className="nx-localnav__inner">
        <ChromeLink className="nx-localnav__name" href={href}>
          {name}
        </ChromeLink>
        {sections.length > 0 ? (
          <nav aria-label="Sections">
            {list("nx-localnav__links")}
            <LocalNavSections>{list()}</LocalNavSections>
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
