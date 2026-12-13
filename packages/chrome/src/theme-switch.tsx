"use client";

import { useId } from "react";
import { themeChoices, type ThemeChoice } from "./theme";
import { useThemeChoice } from "./use-theme-choice";

const labels: Record<ThemeChoice, string> = { light: "Light", dark: "Dark", system: "System" };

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
 *
 * `fallback` is what no saved choice means on this page, and must match the head script's
 * (`<ThemeScript fallback=... />`): Light on the sites, System in the apps (ADR-0020).
 */
export function ThemeSwitch({
  apexHost,
  fallback = "light",
}: {
  apexHost?: string;
  fallback?: ThemeChoice;
}) {
  const [choice, setChoice] = useThemeChoice({ apexHost, fallback });
  const name = useId();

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
            onChange={() => setChoice(value)}
          />
          {labels[value]}
        </label>
      ))}
    </fieldset>
  );
}
