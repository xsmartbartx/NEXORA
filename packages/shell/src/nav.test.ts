import { describe, expect, it } from "vitest";
import { currentHref, groupNavItems } from "./nav";

const items = [
  { label: "Overview", href: "/" },
  { label: "Usage", href: "/usage", group: "Workspace" },
  { label: "Growth", href: "/growth", group: "Workspace" },
  { label: "Control Center", href: "/admin/control-center", group: "Staff" },
  { label: "Admin", href: "/admin", group: "Staff" },
];

describe("currentHref", () => {
  it.each([
    ["/", "/"],
    ["/usage", "/usage"],
    ["/growth/reports", "/growth"],
    ["/admin", "/admin"],
    ["/admin/logs", "/admin"],
    ["/admin/control-center", "/admin/control-center"],
  ])("%s is under %s", (pathname, href) => {
    expect(currentHref(pathname, items)).toBe(href);
  });

  it("marks nothing for a page outside the nav, or a longer word with the same start", () => {
    expect(currentHref("/link/codereviewer", items)).toBeNull();
    expect(currentHref("/usage-export", items)).toBeNull();
  });
});

describe("groupNavItems", () => {
  it("keeps the given order and puts ungrouped items under no heading", () => {
    expect(
      groupNavItems(items).map(({ group, items: grouped }) => [group, grouped.length]),
    ).toEqual([
      [null, 1],
      ["Workspace", 2],
      ["Staff", 2],
    ]);
  });
});
