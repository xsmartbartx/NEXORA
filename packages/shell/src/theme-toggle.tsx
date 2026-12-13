"use client";

import { themeChoices, type ThemeChoice } from "@nexora/chrome/theme";
import { useThemeChoice } from "@nexora/chrome/use-theme-choice";
import { cn } from "@nexora/ui";
import { useId } from "react";
import { platformLinks } from "./platform-links";

const labels: Record<ThemeChoice, string> = { light: "Light", dark: "Dark", system: "System" };

/** 16px line icons, stroke in currentColor, as in the product switcher. */
const icons: Record<ThemeChoice, React.ReactNode> = {
  light: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </>
  ),
  dark: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />,
  system: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
};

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
 * onenexora.com holds in Console, Account and every product, and back. No saved choice is System:
 * the apps followed the device before they had a switch, and still do until the visitor picks.
 */
export function ThemeToggle() {
  const [choice, setChoice] = useThemeChoice({ apexHost: apexHost(), fallback: "system" });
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
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {icons[value]}
          </svg>
          <span className="sr-only">{labels[value]}</span>
        </label>
      ))}
    </fieldset>
  );
}
