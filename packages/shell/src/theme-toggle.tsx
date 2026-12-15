"use client";

import { themeChoices, type ThemeChoice } from "@nexora/chrome/theme";
import { ThemeIcon, themeLabels as labels } from "@nexora/chrome/theme-icons";
import { useThemeChoice } from "@nexora/chrome/use-theme-choice";
import { cn } from "@nexora/ui";
import { useId } from "react";
import { platformLinks } from "./platform-links";

/** The apex host the `nx-theme` cookie is shared on (onenexora.com), from the website's URL. */
function apexHost(): string | undefined {
  try {
    return new URL(platformLinks().website).hostname;
  } catch {
    return undefined;
  }
}

/**
 * The theme switch in the shell's header (ADR-0019, extended to the signed-in apps): Light, Dark
 * and System as three icon radios in a fieldset, so arrow keys and screen readers work as for any
 * radio group. It shares the `nx-theme` cookie with the sites' footer switch, so a choice made on
 * onenexora.com holds in Console, Account and every product, and back. No saved choice is
 * `fallback`: System in the apps on `@nexora/ui`, which followed the device before they had a
 * switch; Light in Console, as on the sites. It must match the app's head script.
 */
export function ThemeToggle({ fallback = "system" }: { fallback?: ThemeChoice } = {}) {
  const [choice, setChoice] = useThemeChoice({ apexHost: apexHost(), fallback });
  const name = useId();

  return (
    <fieldset className="flex items-center gap-0.5 rounded-lg border border-border p-0.5">
      <legend className="sr-only">Theme</legend>
      {themeChoices.map((value) => (
        <label
          key={value}
          title={labels[value]}
          className={cn(
            "flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors",
            "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
            choice === value
              ? "bg-accent text-foreground"
              : "text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          <input
            type="radio"
            name={name}
            value={value}
            checked={choice === value}
            onChange={() => setChoice(value)}
            className="sr-only"
          />
          <ThemeIcon choice={value} className="h-4 w-4" />
          <span className="sr-only">{labels[value]}</span>
        </label>
      ))}
    </fieldset>
  );
}
