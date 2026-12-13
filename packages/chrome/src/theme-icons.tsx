import type { ThemeChoice } from "./theme";

/** The visible names of the three choices, in the switches and their tooltips. */
export const themeLabels: Record<ThemeChoice, string> = {
  light: "Light",
  dark: "Dark",
  system: "System",
};

const paths: Record<ThemeChoice, React.ReactNode> = {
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

/**
 * A sun, a moon or a monitor: 24-unit line icons in currentColor, decorative (the switch names
 * each option in text). Shared by the top bar's switch and the apps' header switch
 * (@nexora/shell's ThemeToggle); the caller sizes it.
 */
export function ThemeIcon({ choice, className }: { choice: ThemeChoice; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[choice]}
    </svg>
  );
}
