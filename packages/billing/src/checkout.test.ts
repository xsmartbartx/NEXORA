import { describe, expect, it, vi } from "vitest";

vi.mock("./stripe-client", () => ({ getStripeClient: () => ({}) }));

import { productsAlreadySubscribed } from "./checkout";

describe("productsAlreadySubscribed", () => {
  it("names a product the organisation still pays for", () => {
    const rows = [
      { product: "sentinel", status: "active" },
      { product: "cspm", status: "past_due" },
      { product: "gateway", status: "canceled" },
    ];
    expect(productsAlreadySubscribed(rows, ["sentinel", "cspm", "gateway"])).toEqual([
      "sentinel",
      "cspm",
    ]);
  });

  it("lets a product with no row, or an ended subscription, check out", () => {
    const rows = [{ product: "gateway", status: "incomplete_expired" }];
    expect(productsAlreadySubscribed(rows, ["gateway", "vigilo"])).toEqual([]);
  });
});
