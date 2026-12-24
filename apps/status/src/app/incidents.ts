export type IncidentStatus = "investigating" | "identified" | "monitoring" | "resolved";

export interface IncidentUpdate {
  /** ISO 8601 in UTC, to the minute: "2026-12-23T16:53Z". Shown as "2026-12-23 16:53 UTC". */
  at: string;
  status: IncidentStatus;
  message: string;
}

export interface Incident {
  id: string;
  title: string;
  startedAt: string;
  updates: IncidentUpdate[];
}

export interface Maintenance {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
}

/** "2026-12-23T16:53Z" as "2026-12-23 16:53 UTC". */
export function formatUtc(at: string): string {
  return at.replace("T", " ").replace(/Z$/, " UTC");
}

/**
 * Hand-published, newest first. Only real incidents, with only what we know:
 * where a time or a cause was not recorded, the entry says so.
 * Add a record here (and deploy) to publish an incident or maintenance window.
 */
export const incidents: Incident[] = [
  {
    id: "2026-12-23-omniflow",
    title: "OmniFlow unavailable",
    startedAt: "2026-12-23T12:32Z",
    updates: [
      {
        at: "2026-12-23T16:53Z",
        status: "resolved",
        message:
          "OmniFlow returned an error (502) from 12:32 to 16:53 UTC. An update left application files unreadable to the app, so it could not start. We restored the file permissions, and our deploy script now guards against this.",
      },
    ],
  },
  {
    id: "2026-12-18-vigilo",
    title: "Vigilo unavailable",
    startedAt: "2026-12-18T17:53Z",
    updates: [
      {
        at: "2026-12-19T10:23Z",
        status: "resolved",
        message:
          "The Vigilo website and API returned an error (502) until 10:23 UTC on 19 December. The exact start is not known: our checks passed at 15:41 UTC on 18 December and failed at 17:53 UTC. An update replaced the storage service with one that could not read the existing data, so the app did not start. We restored the original storage service.",
      },
    ],
  },
  {
    id: "2026-11-18-nexora-cspm",
    title: "NEXORA sites, API and CSPM unreachable",
    startedAt: "2026-11-18T16:29Z",
    updates: [
      {
        at: "2026-11-18T16:35Z",
        status: "resolved",
        message:
          "Our check at 16:29 UTC could not reach the NEXORA sites, the API or CSPM. The next check, at 16:35 UTC, passed. The exact length and the cause were not recorded.",
      },
    ],
  },
];

/** Shown under the list, so nobody takes these entries for updates posted at the time. */
export const incidentsNote =
  "The incidents of 18 November, 18 December and 23 December 2026 were added on 24 December 2026, after the fact.";

export const maintenanceWindows: Maintenance[] = [];
