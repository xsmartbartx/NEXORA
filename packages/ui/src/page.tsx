import * as React from "react";
import { cn } from "./cn";

/** The one content column of a dashboard page: same width, side padding and top space on each. */
export function Page({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8", className)}
      {...props}
    />
  );
}

export interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** A short label over the title, only when it says something the nav does not ("NEXORA Staff"). */
  eyebrow?: React.ReactNode;
  /** Buttons or links on the right, under the text on small screens. */
  actions?: React.ReactNode;
}

export function PageHeader({ title, description, eyebrow, actions }: Readonly<PageHeaderProps>) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-1 text-xs font-medium text-warning">{eyebrow}</p> : null}
        <h1 className="text-2xl font-semibold tracking-tight break-words">{title}</h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export interface SectionProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** A link or button on the heading's line, e.g. "View all". */
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function Section({
  title,
  description,
  action,
  className,
  children,
}: Readonly<SectionProps>) {
  return (
    <section className={cn("mt-10", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {description ? (
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export interface StatCardProps {
  label: React.ReactNode;
  value: React.ReactNode;
  /** One line under the value: what it counts, or a link. */
  note?: React.ReactNode;
}

export function StatCard({ label, value, note }: Readonly<StatCardProps>) {
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 text-[1.75rem] leading-8 font-semibold tracking-tight tabular-nums">
        {value}
      </p>
      {note ? <p className="mt-2 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}
