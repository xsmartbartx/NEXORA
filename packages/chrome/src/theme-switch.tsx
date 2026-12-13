"use client";

import { useId } from "react";
import { themeChoices, type ThemeChoice } from "./theme";
import { ThemeIcon, themeLabels as labels } from "./theme-icons";
import { useThemeChoice } from "./use-theme-choice";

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
 *
 * `icons` is the top bar's compact form: the same radios with a sun, a moon and a monitor, each
 * named by a tooltip and a visually hidden label. The bar's and the footer's switch share one
 * store, so choosing in one moves the other.
 */
export function ThemeSwitch({
  apexHost,
  fallback = "light",
  icons: iconOnly = false,
}: {
  apexHost?: string;
  fallback?: ThemeChoice;
  icons?: boolean;
}) {
  const [choice, setChoice] = useThemeChoice({ apexHost, fallback });
  const name = useId();

  return (
    <fieldset className={iconOnly ? "nx-theme is-icons" : "nx-theme"}>
      <legend className="visually-hidden">Theme</legend>
      {themeChoices.map((value) => (
        <label className="nx-theme__opt" key={value} title={iconOnly ? labels[value] : undefined}>
          <input
            className="nx-theme__input"
            type="radio"
            name={name}
            value={value}
            checked={choice === value}
            onChange={() => setChoice(value)}
          />
          {iconOnly ? (
            <>
              <ThemeIcon choice={value} />
              <span className="visually-hidden">{labels[value]}</span>
            </>
          ) : (
            labels[value]
          )}
        </label>
      ))}
    </fieldset>
  );
}
