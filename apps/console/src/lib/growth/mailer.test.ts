import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EmailError, isEmailConfigured, sendEmail } from "./mailer";
import { composeReportEmail } from "./report-email";

const message = { to: "jane@acme.com", subject: "s", text: "t", html: "<p>t</p>" };

beforeEach(() => {
  vi.stubEnv("POSTMARK_SERVER_TOKEN", "token");
  vi.stubEnv("GROWTH_EMAIL_FROM", "reports@example.com");
});
afterEach(() => vi.unstubAllEnvs());

describe("sendEmail", () => {
  it("posts one message to Postmark", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}"));
    await sendEmail(message, fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://api.postmarkapp.com/email");
    expect(init!.headers).toMatchObject({ "X-Postmark-Server-Token": "token" });
    expect(JSON.parse(init!.body as string)).toEqual({
      From: "reports@example.com",
      To: "jane@acme.com",
      Subject: "s",
      TextBody: "t",
      HtmlBody: "<p>t</p>",
      MessageStream: "outbound",
    });
  });

  it.each([
    ["an address Postmark blocks", 422, { ErrorCode: 406 }, "postmark_406", false],
    ["an unconfirmed sender", 422, { ErrorCode: 400 }, "postmark_400", true],
    ["an outage without a body", 503, null, "postmark_503", true],
  ])("reports %s", async (_label, status, body, code, retry) => {
    const fetchImpl = async () => new Response(body && JSON.stringify(body), { status });
    await expect(sendEmail(message, fetchImpl)).rejects.toMatchObject({ code, retry });
  });

  it("retries a network failure and is off without a sender", async () => {
    const offline = async () => {
      throw new TypeError("fetch failed");
    };
    await expect(sendEmail(message, offline)).rejects.toEqual(new EmailError("network", true));
    vi.stubEnv("GROWTH_EMAIL_FROM", "");
    expect(isEmailConfigured()).toBe(false);
  });
});

describe("composeReportEmail", () => {
  it("has the totals and a link, and escapes the title", () => {
    const email = composeReportEmail(
      {
        title: "Weekly <b>report</b>",
        periodStart: new Date("2026-12-14T00:00:00Z"),
        periodEnd: new Date("2026-12-20T23:59:59.999Z"),
        snapshot: { metrics: { leads: { total: 7 } } },
      },
      "https://console.example.com/",
    );
    expect(email.text).toContain("2026-12-14 to 2026-12-20 (UTC)");
    expect(email.text).toContain("Leads added: 7");
    expect(email.text).toContain("Campaigns created: 0");
    expect(email.text).toContain("https://console.example.com/growth/reports");
    expect(email.html).toContain("Weekly &lt;b&gt;report&lt;/b&gt;");
    expect(email.html).not.toContain("<b>report");
  });
});
