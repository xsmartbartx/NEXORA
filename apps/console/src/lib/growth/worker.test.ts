import { afterEach, describe, expect, it, vi } from "vitest";
import { growthWebhook } from "./events";
import { runSteps, workerIntervalMs } from "./worker";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("workerIntervalMs", () => {
  it.each([
    [undefined, 300_000],
    ["", 300_000],
    ["15", 900_000],
    ["0.1", 60_000],
    ["0", null],
    ["off", null],
  ])("reads %j", (raw, expected) => expect(workerIntervalMs(raw)).toBe(expected));
});

describe("runSteps", () => {
  it("goes on after a step that fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const last = vi.fn(async () => 0);
    await runSteps([
      ["first", async () => Promise.reject(new Error("database is down"))],
      ["last", last],
    ]);
    expect(last).toHaveBeenCalledOnce();
    expect(console.error).toHaveBeenCalledWith("[growth] first failed", "database is down");
  });
});

describe("growthWebhook", () => {
  const configure = (url: string, token = "t", orgId = "org_1") => {
    vi.stubEnv("GROWTH_WEBHOOK_URL", url);
    vi.stubEnv("GROWTH_WEBHOOK_TOKEN", token);
    vi.stubEnv("GROWTH_WEBHOOK_ORG_ID", orgId);
    return growthWebhook();
  };

  it.each([
    "https://n8n.example.com/webhook/x",
    "http://n8n:5678/webhook/x",
    "http://127.0.0.1:5678",
  ])("accepts %s", (url) => expect(configure(url)).toMatchObject({ url }));

  it.each([
    "http://n8n.example.com/webhook/x",
    "https://user:pass@n8n.example.com/",
    "ftp://n8n",
    "n8n:5678",
    "",
  ])("refuses %j", (url) => expect(configure(url)).toBeNull());

  it("needs the token and the organisation too", () => {
    expect(configure("https://n8n.example.com", "")).toBeNull();
    expect(configure("https://n8n.example.com", "t", "")).toBeNull();
  });
});
