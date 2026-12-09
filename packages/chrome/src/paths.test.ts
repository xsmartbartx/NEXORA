import { describe, expect, it } from "vitest";
import { isCurrentSection, isSitePath } from "./paths";

describe("isSitePath", () => {
  it("is true only for a path on this site", () => {
    expect(isSitePath("/pricing")).toBe(true);
    expect(isSitePath("/")).toBe(true);
    expect(isSitePath("https://onenexora.com/pricing")).toBe(false);
    expect(isSitePath("//cdn.example.test/x")).toBe(false);
    expect(isSitePath("#features")).toBe(false);
  });
});

describe("isCurrentSection", () => {
  it("matches the section path and the pages below it on the site it belongs to", () => {
    expect(isCurrentSection("/platform", "/platform", "/platform")).toBe(true);
    expect(isCurrentSection("/platform", "/platform", "/platform/security")).toBe(true);
    expect(isCurrentSection("/platform", "/platform", "/platformer")).toBe(false);
    expect(isCurrentSection("/platform", "/platform", "/")).toBe(false);
  });

  it("never matches an apex link rendered on another host", () => {
    // docs.onenexora.com/products is the docs' products page, not the apex index.
    expect(isCurrentSection("https://onenexora.com/products", "/products", "/products")).toBe(
      false,
    );
  });

  it("needs a section path", () => {
    expect(isCurrentSection("/quickstart", "", "/quickstart")).toBe(false);
  });
});
