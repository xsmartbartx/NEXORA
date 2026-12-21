import type { AuditEvent } from "@nexora/database";

/** The same text on the server and in the browser, whatever the visitor's locale or time zone. */
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

/** Audit events, one row each: what happened, to what, and when (UTC). */
export function ActivityList({ events, empty }: Readonly<{ events: AuditEvent[]; empty: string }>) {
  if (events.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
        {empty}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card">
      {events.map((event) => (
        <li
          key={event.id}
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3"
        >
          <div className="min-w-0">
            <p className="font-mono text-sm break-all">{event.action}</p>
            {event.resourceType ? (
              <p className="mt-0.5 text-xs break-all text-muted-foreground">
                {event.resourceType}
                {event.resourceId ? ` · ${event.resourceId}` : ""}
              </p>
            ) : null}
          </div>
          <time
            className="shrink-0 text-xs text-muted-foreground tabular-nums"
            dateTime={event.createdAt.toISOString()}
          >
            {timeFormat.format(event.createdAt)} UTC
          </time>
        </li>
      ))}
    </ul>
  );
}
