import { describe, expect, it } from "vitest";
import { isPlanDate, isPublishedAddress, publishingPlan } from "./content-plan";

describe("content plan", () => {
  it.each([
    ["2027-01-04", true],
    ["2028-02-29", true],
    ["2027-02-29", false],
    ["2027-13-01", false],
    ["04.01.2027", false],
    ["", false],
  ])("%j is a day: %s", (value, expected) => expect(isPlanDate(value)).toBe(expected));

  it.each([
    ["https://www.linkedin.com/posts/1", true],
    ["http://example.com", false],
    ["javascript:alert(1)", false],
    ["example.com", false],
    [`https://example.com/${"a".repeat(2000)}`, false],
  ])("accepts %j: %s", (value, expected) => expect(isPublishedAddress(value)).toBe(expected));

  it("lists planned items by day, and marks the ones whose day is over", () => {
    const items = [
      { title: "B", plannedFor: "2027-01-05" },
      { title: "No day", plannedFor: null },
      { title: "A", plannedFor: "2027-01-05" },
      { title: "Old", plannedFor: "2027-01-03" },
      { title: "Today", plannedFor: "2027-01-04" },
    ];
    expect(publishingPlan(items, "2027-01-04").map(({ title, late }) => [title, late])).toEqual([
      ["Old", true],
      ["Today", false],
      ["A", false],
      ["B", false],
    ]);
  });
});
