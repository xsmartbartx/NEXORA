"use client";

import { useId, useLayoutEffect, useSyncExternalStore } from "react";
import {
  DARK_QUERY,
  THEME_ATTRIBUTE,
  readThemeChoice,
  resolveTheme,
  themeChoices,
  themeCookies,
  type ThemeChoice,
} from "./theme";

const labels: Record<ThemeChoice, string> = { light: "Light", dark: "Dark", system: "System" };

const listeners = new Set<() => void>();

/** The choice made on this page, so the switch holds it even where cookies are blocked. */
let chosen: ThemeChoice | null = null;

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // A page restored from the back/forward cache reads the cookie again: the choice may have
  // changed on another page or host meanwhile (the head script re-applies it the same way).
  function onPageShow(event: PageTransitionEvent) {
    if (!event.persisted) return;
    chosen = null;
    listener();
  }
  window.addEventListener("pageshow", onPageShow);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("pageshow", onPageShow);
  };
}

function currentChoice(): ThemeChoice {
  return chosen ?? readThemeChoice(document.cookie);
}

/** The static HTML cannot know the choice, so no option is checked there; hydration fills it in. */
function noChoice(): null {
  return null;
}

function applyTheme(choice: ThemeChoice) {
  const prefersDark = window.matchMedia(DARK_QUERY).matches;
  document.documentElement.setAttribute(THEME_ATTRIBUTE, resolveTheme(choice, prefersDark));
}

function saveThemeChoice(choice: ThemeChoice, apexHost: string | undefined) {
  for (const cookie of themeCookies(choice, window.location, apexHost)) document.cookie = cookie;
  chosen = choice;
  applyTheme(choice);
  notify();
}

/**
 * The theme switch in the footer's bottom row: Light, Dark and System as a compact segmented
 * control built from native radios in a fieldset (arrow keys, screen readers and forced colours
 * as for any radio group). A choice applies at once, is saved for a year in the `nx-theme` cookie
 * on the apex domain (so it holds on every NEXORA host; host-only on localhost and previews) and
 * the head script (`ThemeScript`) applies it before the first paint of every later page. While the
 * choice is System that script also follows the device when it switches.
 *
 * Hidden until the head script has run (chrome.css), so without JavaScript there is no control
 * that cannot work.
 */
export function ThemeSwitch({ apexHost }: { apexHost?: string }) {
  const choice = useSyncExternalStore(subscribe, currentChoice, noChoice);
  const name = useId();

  // The head script set the theme before the first paint, so in production this changes nothing.
  // In development React resets <html>'s attributes when Strict Mode remounts the root layout;
  // this puts the theme back before that frame is painted.
  useLayoutEffect(() => {
    applyTheme(currentChoice());
  }, []);

  return (
    <fieldset className="nx-theme">
      <legend className="visually-hidden">Theme</legend>
      {themeChoices.map((value) => (
        <label className="nx-theme__opt" key={value}>
          <input
            className="nx-theme__input"
            type="radio"
            name={name}
            value={value}
            checked={choice === value}
            onChange={() => saveThemeChoice(value, apexHost)}
          />
          {labels[value]}
        </label>
      ))}
    </fieldset>
  );
}
