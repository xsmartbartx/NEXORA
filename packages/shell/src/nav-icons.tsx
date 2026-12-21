import type { ReactNode } from "react";

/** 24px line icons for the sidebar, drawn on one grid with one stroke. */
const icons = {
  overview: (
    <>
      <rect x="3.5" y="3.5" width="7" height="8" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="5" rx="1.5" />
      <rect x="13.5" y="11.5" width="7" height="9" rx="1.5" />
      <rect x="3.5" y="14.5" width="7" height="6" rx="1.5" />
    </>
  ),
  products: (
    <>
      <path d="M12 3.5 20 8v8l-8 4.5L4 16V8z" />
      <path d="m4 8 8 4.5L20 8M12 12.5v8" />
    </>
  ),
  usage: <path d="M3.5 12.5h4l3-8 4 15 2.5-7h3.5" />,
  analytics: <path d="M4 20.5h16M7 17v-5M12 17V5.5M17 17V9" />,
  growth: (
    <>
      <path d="m3.5 17 6-6 4 4 7-8" />
      <path d="M15.5 7h5v5" />
    </>
  ),
  organisation: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.9a3.5 3.5 0 0 1 0 6.2M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
    </>
  ),
  keys: (
    <>
      <circle cx="8" cy="15.5" r="4.5" />
      <path d="m11.5 12.5 8-8M16 8l3 3" />
    </>
  ),
  security: (
    <>
      <path d="M12 3.5 19.5 6v6c0 4.5-3.2 7.4-7.5 8.5C7.7 19.4 4.5 16.5 4.5 12V6z" />
      <path d="m9 12 2.2 2.200L15.5 10" />
    </>
  ),
  billing: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2" />
      <path d="M3 10h18M7 14.500h4" />
    </>
  ),
  control: (
    <>
      <path d="M4 17a8.5 8.5 0 1 1 16 0" />
      <path d="m12 15 4-5" />
    </>
  ),
  admin: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type NavIconName = keyof typeof icons;

export function NavIcon({ name, className }: Readonly<{ name: NavIconName; className?: string }>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {icons[name]}
    </svg>
  );
}
