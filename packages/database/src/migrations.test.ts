import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Drizzle applies the journal's entries, not the folder's files: a .sql file the journal does not
// list never runs, and an entry no newer than the database's newest is skipped. A merge that
// renumbers migrations can break either silently, as when a later 0013 took over the journal entry
// of 0013_subscriptions_bundle_rows (restored as 0018).
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "drizzle");
const journal = JSON.parse(readFileSync(path.join(dir, "meta", "_journal.json"), "utf8")) as {
  entries: { idx: number; when: number; tag: string }[];
};
const files = readdirSync(dir)
  .filter((name) => name.endsWith(".sql"))
  .map((name) => name.replace(/\.sql$/, ""))
  .sort();

describe("migrations journal", () => {
  it("lists every migration file, and only those", () => {
    expect(journal.entries.map((entry) => entry.tag).sort()).toEqual(files);
  });

  it("numbers the entries in order, each tag starting with its index", () => {
    journal.entries.forEach((entry, i) => {
      expect(entry.idx).toBe(i);
      expect(entry.tag.startsWith(String(i).padStart(4, "0") + "_")).toBe(true);
    });
  });

  it("dates every entry after the one before, so Drizzle never skips one", () => {
    const dates = journal.entries.map((entry) => entry.when);
    dates.slice(1).forEach((when, i) => {
      expect(when).toBeGreaterThan(dates[i] ?? 0);
    });
  });
});
