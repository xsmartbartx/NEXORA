import { describe, expect, it } from "vitest";
import { countWord, hostOf } from "./format";

describe("countWord", () => {
  it("spells zero to twelve", () => {
    expect(countWord(0)).toBe("Zero");
    expect(countWord(8)).toBe("Eight");
    expect(countWord(12)).toBe("Twelve");
  });

  it("falls back to digits beyond twelve", () => {
    expect(countWord(13)).toBe("13");
    expect(countWord(100)).toBe("100");
  });
});

describe("hostOf", () => {
  it("returns the host of a URL, port included", () => {
    expect(hostOf("https://status.onenexora.com/history")).toBe("status.onenexora.com");
    expect(hostOf("http://localhost:3000/")).toBe("localhost:3000");
  });

  it("returns the input when it is not an absolute URL", () => {
    expect(hostOf("/products")).toBe("/products");
    expect(hostOf("")).toBe("");
  });
});
