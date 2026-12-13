"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import {
  DARK_QUERY,
  THEME_ATTRIBUTE,
  readThemeChoice,
  resolveTheme,
  themeCookies,
  type ThemeChoice,
} from "./theme";

/**
 * The visitor's theme choice as React state, shared by the sites' footer switch (theme-switch.tsx)
 * and the signed-in apps' header switch (@nexora/shell). Every switch on the page reads the same
 * store, so two of them never disagree.
 */

const listeners = new Set<() => void>();

/** The choice made on this page, so a switch holds it even where cookies are blocked. */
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

function readChoice(fallback: ThemeChoice): ThemeChoice {
  if (chosen) return chosen;
  try {
    return readThemeChoice(document.cookie, fallback);
  } catch {
    return fallback;
  }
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
  try {
    for (const cookie of themeCookies(choice, window.location, apexHost)) document.cookie = cookie;
  } catch {
    // Cookies blocked: the choice still holds on this page.
  }
  chosen = choice;
  applyTheme(choice);
  notify();
}

/**
 * The current choice (null until hydrated) and a setter that applies it at once and saves it for a
 * year in the `nx-theme` cookie on the apex domain. `fallback` is what no saved choice means here:
 * it must match the head script the page renders (`themeScript` or `appThemeScript`).
 */
export function useThemeChoice({
  apexHost,
  fallback = "light",
}: {
  apexHost?: string;
  fallback?: ThemeChoice;
}): [ThemeChoice | null, (choice: ThemeChoice) => void] {
  const choice = useSyncExternalStore(subscribe, () => readChoice(fallback), noChoice);

  // The head script set the theme before the first paint, so in production this changes nothing.
  // In development React resets <html>'s attributes when Strict Mode remounts the root layout;
  // this puts the theme back before that frame is painted.
  useLayoutEffect(() => {
    applyTheme(readChoice(fallback));
  }, [fallback]);

  return [choice, (next) => saveThemeChoice(next, apexHost)];
}
