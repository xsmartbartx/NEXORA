import { describe, expect, it } from "vitest";
import { formatUtc, incidents } from "./incidents";

const UTC_MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;

describe("published incidents", () => {
  it("are listed newest first, each with its own id", () => {
    const starts = incidents.map((i) => i.startedAt);
    expect(starts).toEqual([...starts].sort().reverse());
    expect(new Set(incidents.map((i) => i.id)).size).toBe(incidents.length);
  });

  it("use UTC times to the minute, with no update before the start", () => {
    for (const incident of incidents) {
      expect(incident.startedAt).toMatch(UTC_MINUTE);
      expect(incident.updates.length).toBeGreaterThan(0);
      for (const update of incident.updates) {
        expect(update.at).toMatch(UTC_MINUTE);
        expect(update.at >= incident.startedAt).toBe(true);
      }
    }
  });

  it("show times in a readable form", () => {
    expect(formatUtc("2026-12-23T16:53Z")).toBe("2026-12-23 16:53 UTC");
  });
});
