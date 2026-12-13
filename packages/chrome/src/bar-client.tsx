"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Icon, IconTile } from "./icons";
import { ChromeLink } from "./link";
import type { NavCategory, NavLink, SearchEntry } from "./nav";
import { isCurrentSection, isSitePath } from "./paths";

/**
 * The interactive parts of the top bar: the Products flyout, the search
 * panel, the mobile sheet and the scroll state. Everything else in the bar is
 * server-rendered markup (global-bar.tsx).
 *
 * One layer is open at a time. Escape closes it and returns focus to the
 * button that opened it; a route change closes it.
 */
type Layer = "products" | "search" | "sheet" | null;

interface BarState {
  layer: Layer;
  open: (layer: Exclude<Layer, null>, trigger: HTMLElement | null) => void;
  close: (restoreFocus?: boolean) => void;
  /** Closes `which` only if it is still the open layer, so a late timer cannot close another one. */
  closeIfOpen: (which: Exclude<Layer, null>) => void;
}

const BarContext = createContext<BarState | null>(null);

function useBar(): BarState {
  const state = useContext(BarContext);
  if (!state) throw new Error("GlobalBar parts must render inside <BarProvider>.");
  return state;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Path of an href, so "/vigilo" and "https://onenexora.com/vigilo" both compare by path. */
function pathOf(href: string): string {
  try {
    return new URL(href, "https://apex.invalid").pathname;
  } catch {
    return href;
  }
}

/**
 * Whether Escape should send focus back to the open layer's trigger: focus is inside a layer
 * (`data-nx-layer`), on the trigger itself, or nowhere. A layer opened by hover while the user
 * was reading the page leaves their focus where it was.
 */
function focusBelongsToLayer(trigger: HTMLElement | null): boolean {
  const active = document.activeElement;
  return (
    !active ||
    active === document.body ||
    active === trigger ||
    active.closest("[data-nx-layer]") !== null
  );
}

/**
 * Whether following `link` leaves this document as it is (same path and query, no fragment,
 * same tab). Closing a layer for such a link returns focus to its trigger; a link that
 * navigates leaves focus to the new page.
 */
function staysOnPage(link: HTMLElement): boolean {
  if (!(link instanceof HTMLAnchorElement) || link.target) return false;
  return (
    link.origin === location.origin &&
    link.pathname === location.pathname &&
    link.search === location.search &&
    !link.hash
  );
}

/**
 * Listens on a container for events from the elements inside it that match `selector` (links in
 * a menu, options in the search list). Pressing Enter on a link fires the same click, so keyboard
 * users are covered. Attaching the listener here, not as a JSX handler on the container, keeps the
 * container from reading as a clickable non-interactive element. `when` re-attaches the listener
 * when the container's content appears.
 */
function useDelegated(
  ref: RefObject<HTMLElement | null>,
  type: "click" | "mousemove",
  selector: string,
  handler: (match: HTMLElement) => void,
  when: boolean,
) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    function onEvent(event: Event) {
      const match = (event.target as Element | null)?.closest<HTMLElement>(selector);
      if (match && node?.contains(match)) latest.current(match);
    }
    node.addEventListener(type, onEvent);
    return () => node.removeEventListener(type, onEvent);
  }, [ref, type, selector, when]);
}

export function BarProvider({ children }: { children: ReactNode }) {
  const [layer, setLayer] = useState<Layer>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const pathname = usePathname();

  const open = useCallback((next: Exclude<Layer, null>, trigger: HTMLElement | null) => {
    triggerRef.current = trigger;
    setLayer(next);
  }, []);

  const close = useCallback((restoreFocus = false) => {
    setLayer(null);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const closeIfOpen = useCallback((which: Exclude<Layer, null>) => {
    setLayer((current) => (current === which ? null : current));
  }, []);

  // A navigation closes whatever is open (links inside the flyout, sheet and search).
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setLayer(null);
  }

  // Escape closes the open layer; Ctrl/Cmd+K opens search. The spec's bare "/"
  // shortcut is left out: a single-character shortcut that cannot be turned
  // off fails WCAG 2.1.4 (Character Key Shortcuts) for speech-input users.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && layer) {
        event.preventDefault();
        close(focusBelongsToLayer(triggerRef.current));
        return;
      }
      const searchButton = document.querySelector<HTMLElement>("[data-nx-search-open]");
      if ((event.key === "k" || event.key === "K") && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        open("search", searchButton);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [layer, open, close]);

  // The sheet is modal: lock the page behind it.
  useEffect(() => {
    document.body.classList.toggle("is-locked", layer === "sheet");
    return () => document.body.classList.remove("is-locked");
  }, [layer]);

  // Leaving the desktop or mobile range closes the layer that only exists there.
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setLayer((current) => (current === "search" ? current : null));
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, []);

  const value = useMemo(
    () => ({ layer, open, close, closeIfOpen }),
    [layer, open, close, closeIfOpen],
  );
  return <BarContext.Provider value={value}>{children}</BarContext.Provider>;
}

/**
 * Scroll state of the bar (and the product local nav): a hairline once the
 * page has scrolled, the dark variant while a dark or ink band sits under the
 * bar's bottom edge, and `aria-current` on the bar's links of the current
 * section (`data-nx-match`; only links that are paths on this site, so the
 * apex sections never light up on another host). Renders nothing.
 */
export function BarScrollState({ barId }: { barId: string }) {
  const pathname = usePathname();

  useEffect(() => {
    const bar = document.getElementById(barId);
    if (!bar) return;
    const localnav = document.querySelector<HTMLElement>("[data-nx-localnav]");

    for (const link of bar.querySelectorAll<HTMLAnchorElement>("a[data-nx-match]")) {
      const href = link.getAttribute("href") ?? "";
      if (isCurrentSection(href, link.dataset.nxMatch ?? "", pathname)) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    }

    // Top-level bands only: a surface nested inside another band does not count.
    const bands = Array.from(
      document.querySelectorAll<HTMLElement>("main [data-nx-surface], footer[data-nx-surface]"),
    ).filter((band) => !band.parentElement?.closest("[data-nx-surface]"));

    let frame = 0;
    function update() {
      frame = 0;
      bar!.classList.toggle("is-scrolled", window.scrollY > 0);
      const edge = bar!.offsetHeight + (localnav ? localnav.offsetHeight : 0);
      let surface = "light";
      for (const band of bands) {
        const rect = band.getBoundingClientRect();
        if (rect.top <= edge && rect.bottom > edge) {
          surface = band.dataset.nxSurface ?? "light";
          break;
        }
      }
      const dark = surface === "dark" || surface === "ink";
      for (const element of [bar, localnav]) {
        if (!element) continue;
        if (dark) element.setAttribute("data-nx-surface", "dark");
        else element.removeAttribute("data-nx-surface");
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [barId, pathname]);

  return null;
}

/** Dims the page under the flyout or search panel; a click closes them. */
export function BarScrim() {
  const { layer, close } = useBar();
  const isOpen = layer === "products" || layer === "search";
  return (
    <div
      className={isOpen ? "nx-scrim is-open" : "nx-scrim"}
      aria-hidden="true"
      onClick={() => close()}
    />
  );
}

/**
 * Whether keyboard focus is inside `node`, where closing it would hide the focused element.
 * Focus a mouse leaves on a link (middle- or right-click, press and drag off) does not match
 * :focus-visible and does not count, so the panel still closes when the pointer leaves.
 */
function hasKeyboardFocusWithin(node: HTMLElement | null): boolean {
  const active = document.activeElement;
  return !!active && !!node?.contains(active) && active.matches(":focus-visible");
}

/** Closes a non-modal layer when focus moves outside it (without moving focus). */
function useCloseOnFocusOut(
  isOpen: boolean,
  refs: RefObject<HTMLElement | null>[],
  close: () => void,
) {
  useEffect(() => {
    if (!isOpen) return;
    function onFocusIn(event: FocusEvent) {
      const target = event.target as Node | null;
      if (refs.some((ref) => ref.current?.contains(target))) return;
      close();
    }
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, [isOpen, refs, close]);
}

/**
 * The Products disclosure: a button with aria-expanded/aria-controls and a
 * full-width panel of products grouped by category. Opens on click,
 * Enter/Space, or (on fine pointers) after 150ms of hover; closes 300ms after
 * the pointer leaves, on Escape, on the scrim or when focus leaves it. Hover
 * never replaces another open layer (search, the sheet), pending hover timers
 * are dropped whenever the open layer changes, and while keyboard focus
 * is on a link in the panel the pointer leaving does not close it (WCAG 1.4.13):
 * focus leaving does.
 */
export function ProductsFlyout({
  categories,
  explore,
}: {
  categories: NavCategory[];
  explore: NavLink[];
}) {
  const { layer, open, close, closeIfOpen } = useBar();
  const isOpen = layer === "products";
  const pathname = usePathname();
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRef = useRef<HTMLLIElement>(null);
  const timers = useRef<{ open?: number; close?: number; hoverOpenedAt: number }>({
    hoverOpenedAt: 0,
  });

  const closeQuietly = useCallback(() => close(), [close]);
  const focusRefs = useMemo(() => [itemRef], []);
  useCloseOnFocusOut(isOpen, focusRefs, closeQuietly);
  // A link to the page already open does not navigate, so close here too, returning
  // focus to Products for it (the focused link is about to be hidden).
  const flyoutRef = useRef<HTMLDivElement>(null);
  const closeForLink = useCallback((link: HTMLElement) => close(staysOnPage(link)), [close]);
  useDelegated(flyoutRef, "click", "a", closeForLink, isOpen);

  // A timer set for one layer state must not act on the next: opening search or
  // the sheet, Escape, the scrim or a navigation drops a pending hover open or
  // close (and so does unmounting).
  useEffect(() => {
    const pending = timers.current;
    return () => {
      window.clearTimeout(pending.open);
      window.clearTimeout(pending.close);
    };
  }, [layer]);

  const finePointer = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  // Products is the current section on a product page and on /products (spec §7):
  // weight 500 and the indicator, marked with data-current (aria-current does
  // not belong on a disclosure button). Only on the apex site, where these links
  // are paths: on another host they are absolute, and docs' /products is not it.
  const sectionCurrent =
    explore.some(
      (item) => item.match === "/products" && isCurrentSection(item.href, item.match, pathname),
    ) ||
    categories.some((category) =>
      category.products.some((product) =>
        isCurrentSection(product.href, pathOf(product.href), pathname),
      ),
    );

  function onEnter() {
    if (!finePointer()) return;
    window.clearTimeout(timers.current.close);
    // Already open, or another layer (search, the sheet) is: hover does not take over.
    if (layer !== null) return;
    timers.current.open = window.setTimeout(() => {
      open("products", buttonRef.current);
      timers.current.hoverOpenedAt = Date.now();
    }, 150);
  }

  function onLeave() {
    window.clearTimeout(timers.current.open);
    if (!finePointer() || !isOpen) return;
    timers.current.close = window.setTimeout(() => {
      if (hasKeyboardFocusWithin(flyoutRef.current)) return;
      closeIfOpen("products");
    }, 300);
  }

  function onClick() {
    // A click right after hover opened the panel would otherwise close it again.
    if (isOpen && Date.now() - timers.current.hoverOpenedAt < 600) return;
    if (isOpen) close();
    else open("products", buttonRef.current);
  }

  return (
    <li ref={itemRef} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <button
        ref={buttonRef}
        type="button"
        className={sectionCurrent ? "nx-nav__link is-current" : "nx-nav__link"}
        data-current={sectionCurrent ? "true" : undefined}
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={onClick}
      >
        Products
        <Icon name="chevron-down" />
      </button>
      <div
        ref={flyoutRef}
        className={isOpen ? "nx-flyout is-open" : "nx-flyout"}
        id={panelId}
        data-nx-layer=""
        data-nx-surface="light"
      >
        <div className="nx-flyout__inner">
          {flyoutColumns(categories).map((column, index) => (
            <div key={index}>
              {column.map((category) => (
                <div className="nx-flyout__group" key={category.id}>
                  <p className="nx-flyout__heading" id={`${panelId}-${category.id}`}>
                    {category.label}
                  </p>
                  <ul
                    className={
                      category.products.length > 2 ? "nx-flyout__list is-2up" : "nx-flyout__list"
                    }
                    aria-labelledby={`${panelId}-${category.id}`}
                  >
                    {category.products.map((product) => {
                      const current = isSitePath(product.href) && pathOf(product.href) === pathname;
                      return (
                        <li
                          key={product.slug}
                          className={current ? "nx-pitem is-current" : "nx-pitem"}
                          data-art={product.art}
                        >
                          <IconTile art={product.art} />
                          <div>
                            <ChromeLink
                              className="nx-pitem__name"
                              href={product.href}
                              aria-current={current ? "page" : undefined}
                            >
                              {product.name}
                            </ChromeLink>
                            {product.badge ? (
                              <span className="badge badge-neutral">{product.badge}</span>
                            ) : null}
                            <p className="nx-pitem__tag">{product.tagline}</p>
                            <a className="nx-pitem__open" href={product.openHref}>
                              Open<span className="visually-hidden"> {product.name}</span>
                            </a>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          ))}
          <div className="nx-flyout__side">
            <p className="nx-flyout__heading" id={`${panelId}-explore`}>
              Explore
            </p>
            <ul aria-labelledby={`${panelId}-explore`}>
              {explore.map((item) => (
                <li key={item.href}>
                  <ChromeLink href={item.href}>{item.label}</ChromeLink>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </li>
  );
}

/**
 * Lays the categories out in the flyout's three product columns: the first
 * (largest) category gets the wide column, the next one the second column,
 * and the rest stack in the third.
 */
function flyoutColumns(categories: NavCategory[]): NavCategory[][] {
  const [first, second, ...rest] = categories;
  return [first ? [first] : [], second ? [second] : [], rest].filter((column) => column.length);
}

/**
 * Search: a button that opens a panel with a combobox over a static index
 * (products, pages, docs). Arrow keys move through the options, Enter opens
 * one, Escape closes the panel and returns focus.
 */
export function SearchPanel({ index }: { index: SearchEntry[] }) {
  const { layer, open, close } = useBar();
  const isOpen = layer === "search";
  const panelId = useId();
  const listId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);

  const closeQuietly = useCallback(() => close(), [close]);
  const focusRefs = useMemo(() => [panelRef, buttonRef], []);
  useCloseOnFocusOut(isOpen, focusRefs, closeQuietly);

  // Each opening starts from an empty query; focus moves into the field.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setQuery("");
      setActive(-1);
    }
  }
  useEffect(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);

  const trimmed = query.trim().toLowerCase();
  const results = index.filter((entry) =>
    trimmed
      ? `${entry.title} ${entry.detail} ${entry.group}`.toLowerCase().includes(trimmed)
      : entry.quick,
  );
  const groups: { name: string; entries: SearchEntry[] }[] = [];
  for (const entry of results) {
    const group = groups.find((candidate) => candidate.name === entry.group);
    if (group) group.entries.push(entry);
    else groups.push({ name: entry.group, entries: [entry] });
  }
  const optionId = (position: number) => `${listId}-option-${position}`;
  // Options are numbered in display order (grouped), so keys, clicks and hover all use this list.
  const ordered = groups.flatMap((group) => group.entries);

  function go(entry: SearchEntry | undefined) {
    if (entry) window.location.assign(entry.href);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (ordered.length) setActive((current) => (current + 1) % ordered.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (ordered.length) setActive((current) => (current <= 0 ? ordered.length - 1 : current - 1));
    } else if (event.key === "Enter" && active > -1) {
      event.preventDefault();
      go(ordered[active]);
    }
  }

  useEffect(() => {
    if (active < 0) return;
    document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" });
  });

  const listRef = useRef<HTMLDivElement>(null);
  const optionAt = (element: HTMLElement) => Number(element.dataset.position);
  useDelegated(
    listRef,
    "click",
    '[role="option"]',
    (option) => go(ordered[optionAt(option)]),
    isOpen,
  );
  useDelegated(
    listRef,
    "mousemove",
    '[role="option"]',
    (option) => setActive(optionAt(option)),
    isOpen,
  );

  let position = -1;
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="nx-iconbtn"
        data-nx-search-open=""
        aria-label="Search"
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => (isOpen ? close(true) : open("search", buttonRef.current))}
      >
        <Icon name="search" />
      </button>
      <div
        ref={panelRef}
        className={isOpen ? "nx-search is-open" : "nx-search"}
        id={panelId}
        data-nx-layer=""
        data-nx-surface="light"
        role="dialog"
        aria-label="Search"
      >
        <div className="nx-search__inner">
          <div className="nx-search__field">
            <Icon name="search" />
            <input
              ref={inputRef}
              className="nx-search__input"
              type="search"
              role="combobox"
              aria-expanded={isOpen}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={active > -1 ? optionId(active) : undefined}
              aria-label="Search products and pages"
              placeholder="Search products and pages"
              autoComplete="off"
              spellCheck={false}
              tabIndex={isOpen ? 0 : -1}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(-1);
              }}
              onKeyDown={onKeyDown}
            />
          </div>
          <div
            ref={listRef}
            className="nx-search__results"
            id={listId}
            role="listbox"
            aria-label="Search results"
          >
            {groups.map((group, groupIndex) => (
              <div
                className="nx-search__group"
                role="group"
                aria-labelledby={`${listId}-group-${groupIndex}`}
                key={group.name}
              >
                <div className="nx-search__ghead" id={`${listId}-group-${groupIndex}`}>
                  {trimmed || groupIndex > 0 ? group.name : `Quick links: ${group.name}`}
                </div>
                {group.entries.map((entry) => {
                  position += 1;
                  const mine = position;
                  return (
                    <div
                      key={`${entry.group}-${entry.href}`}
                      id={optionId(mine)}
                      role="option"
                      aria-selected={mine === active}
                      className={mine === active ? "nx-search__opt is-active" : "nx-search__opt"}
                      data-position={mine}
                    >
                      {entry.art ? <IconTile art={entry.art} /> : null}
                      <span>{entry.title}</span>
                      <small>{entry.detail}</small>
                    </div>
                  );
                })}
              </div>
            ))}
            {results.length === 0 ? (
              <p className="nx-search__empty">
                No results for &ldquo;{query.trim()}&rdquo;. Try a product name, Docs or Pricing.
              </p>
            ) : null}
          </div>
          <p className="visually-hidden" aria-live="polite">
            {trimmed ? `${results.length} ${results.length === 1 ? "result" : "results"}` : ""}
          </p>
          <p className="nx-search__hint">
            <kbd>↑</kbd> <kbd>↓</kbd> to move, <kbd>Enter</kbd> to open, <kbd>Esc</kbd> to close.
          </p>
        </div>
      </div>
    </>
  );
}

/** The menu button shown below 1024px; opens the full-screen sheet. */
export function MenuButton({ sheetId }: { sheetId: string }) {
  const { layer, open } = useBar();
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={ref}
      type="button"
      className="nx-iconbtn nx-menu-btn"
      aria-label="Menu"
      aria-expanded={layer === "sheet"}
      aria-controls={sheetId}
      onClick={() => open("sheet", ref.current)}
    >
      <Icon name="menu" />
    </button>
  );
}

/**
 * The full-screen mobile and tablet sheet: a modal dialog with focus trapped
 * inside, the page behind it locked, and Products expanding in place.
 * `top` is the wordmark row, `links` the top-level links (server-rendered).
 */
export function MobileSheet({
  id,
  wordmark,
  categories,
  links,
  signIn,
  console: consoleLink,
  theme,
}: {
  id: string;
  wordmark: ReactNode;
  categories: NavCategory[];
  links: ReactNode;
  signIn: NavLink;
  console: NavLink;
  /** The theme switch, under the buttons: below 640px the bar itself has no room for it. */
  theme?: ReactNode;
}) {
  const { layer, close } = useBar();
  const isOpen = layer === "sheet";
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const productsId = useId();
  const [productsOpen, setProductsOpen] = useState(false);
  // Any link in the sheet closes it, the wordmark included: a link to the page
  // already open does not navigate, so the route change would not close it, and
  // focus goes back to the Menu button instead of dropping out of the inert sheet.
  useDelegated(sheetRef, "click", "a", (link) => close(staysOnPage(link)), isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(() => closeRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);

  function trapFocus(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab" || !sheetRef.current) return;
    const focusable = Array.from(sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (element) => element.offsetParent !== null,
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      ref={sheetRef}
      className={isOpen ? "nx-sheet is-open" : "nx-sheet"}
      id={id}
      data-nx-layer=""
      data-nx-surface="light"
      role="dialog"
      aria-modal="true"
      aria-label="Menu"
      inert={!isOpen}
      onKeyDown={trapFocus}
    >
      <div className="nx-sheet__top">
        {wordmark}
        <button
          ref={closeRef}
          type="button"
          className="nx-iconbtn"
          aria-label="Close menu"
          onClick={() => close(true)}
        >
          <Icon name="close" />
        </button>
      </div>
      <nav className="nx-sheet__body" aria-label="Global menu">
        <ul>
          <li>
            <button
              type="button"
              className="nx-sheet__link"
              aria-expanded={productsOpen}
              aria-controls={productsId}
              onClick={() => setProductsOpen((value) => !value)}
            >
              Products
              <Icon name="chevron-down" />
            </button>
            <div className="nx-sheet__products" id={productsId} hidden={!productsOpen}>
              {categories.map((category) => (
                <div className="nx-sheet__group" key={category.id}>
                  <p className="nx-sheet__ghead" id={`${productsId}-${category.id}`}>
                    {category.label}
                  </p>
                  <ul aria-labelledby={`${productsId}-${category.id}`}>
                    {category.products.map((product) => (
                      <li key={product.slug}>
                        <ChromeLink className="nx-sheet__prow" href={product.href}>
                          <IconTile art={product.art} />
                          {product.name}
                          {product.badge ? (
                            <span className="badge badge-neutral">{product.badge}</span>
                          ) : null}
                        </ChromeLink>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </li>
          {links}
        </ul>
      </nav>
      <div className="nx-sheet__foot">
        <a className="btn btn-primary btn-lg btn-pill btn-block" href={consoleLink.href}>
          {consoleLink.label}
        </a>
        <a className="btn btn-secondary btn-lg btn-pill btn-block" href={signIn.href}>
          {signIn.label}
        </a>
        {theme ? <div className="nx-sheet__theme">{theme}</div> : null}
      </div>
    </div>
  );
}

/**
 * A local nav section link. It reads the path itself, so a link with a `match` path carries
 * `aria-current` in the server HTML of a static page too, not only once the page has hydrated.
 */
export function LocalNavLink({ link }: { link: NavLink }) {
  const pathname = usePathname();
  const current = isCurrentSection(link.href, link.match ?? "", pathname);
  return (
    <ChromeLink href={link.href} aria-current={current ? "page" : undefined}>
      {link.label}
    </ChromeLink>
  );
}

/** A disclosure for the product local nav's "Sections" menu below 1024px. */
export function LocalNavSections({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  useDelegated(menuRef, "click", "a", () => setOpen(false), isOpen);

  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!isOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onPointer(event: MouseEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    }
    // Like the flyout and search: focus leaving the menu closes it, without moving focus.
    function onFocusIn(event: FocusEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onPointer);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onPointer);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [isOpen]);

  return (
    <div className="nx-localnav__sections" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className="nx-localnav__toggle"
        aria-expanded={isOpen}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        Sections
        <Icon name="chevron-down" />
      </button>
      <div
        ref={menuRef}
        className="nx-localnav__menu"
        id={menuId}
        data-nx-surface="light"
        hidden={!isOpen}
      >
        {children}
      </div>
    </div>
  );
}

/** A footer column that becomes a disclosure below 640px (CSS shows the button only there). */
export function FooterColumnToggle({
  title,
  bodyId,
  children,
}: {
  title: string;
  bodyId: string;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <h2 className="nx-footer__h">
        <span className="nx-footer__label">{title}</span>
        <button
          type="button"
          className="nx-footer__toggle"
          aria-expanded={isOpen}
          aria-controls={bodyId}
          onClick={() => setOpen((value) => !value)}
        >
          <span>{title}</span>
          <Icon name="chevron-down" />
        </button>
      </h2>
      <div className={isOpen ? "nx-footer__body" : "nx-footer__body is-collapsed"} id={bodyId}>
        {children}
      </div>
    </>
  );
}
