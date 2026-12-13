import { describe, expect, it } from "vitest";
import { ago, money, percent } from "./format";

describe("money", () => {
  it("drops the cents of a whole-dollar amount", () => {
    expect(money(2900)).toBe("$29");
    expect(money(0)).toBe("$0");
    expect(money(1_234_500)).toBe("$12,345");
  });

  it("shows two decimals otherwise", () => {
    expect(money(1999)).toBe("$19.99");
    expect(money(1050)).toBe("$10.50");
  });
});

describe("percent", () => {
  it("formats a value with the asked digits, and a dash for no value", () => {
    expect(percent(12.345)).toBe("12%");
    expect(percent(12.345, 1)).toBe("12.3%");
    expect(percent(null)).toBe("—");
  });
});

describe("ago", () => {
  const now = Date.parse("2026-12-13T12:00:00Z");
  const before = (ms: number) => new Date(now - ms);

  it("says never for no date", () => {
    expect(ago(null, now)).toBe("never");
  });

  it.each([
    [0, "just now"],
    [89_000, "just now"],
    [5 * 60_000, "5 min ago"],
    [3 * 3_600_000, "3 h ago"],
    [3 * 86_400_000, "3 days ago"],
  ])("%d ms ago reads %s", (ms, text) => {
    expect(ago(before(ms), now)).toBe(text);
  });

  it("accepts an ISO string, and treats a future date as just now", () => {
    expect(ago("2026-12-13T11:00:00Z", now)).toBe("60 min ago");
    expect(ago(new Date(now + 60_000), now)).toBe("just now");
  });
});
