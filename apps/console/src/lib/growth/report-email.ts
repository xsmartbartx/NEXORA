import type { EmailMessage } from "./mailer";

const COUNTS = [
  ["campaigns", "Campaigns created"],
  ["content", "Content items created"],
  ["approvals", "Approvals requested"],
  ["leads", "Leads added"],
  ["experiments", "Experiments created"],
] as const;

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const day = (date: Date) => date.toISOString().slice(0, 10);

/** The email for one report: its totals and a link. It carries no lead or member details. */
export function composeReportEmail(
  report: { title: string; periodStart: Date; periodEnd: Date; snapshot: unknown },
  consoleUrl: string,
): Omit<EmailMessage, "to"> {
  const metrics =
    (report.snapshot as { metrics?: Record<string, { total?: number } | undefined> }).metrics ?? {};
  const rows = COUNTS.map(([key, label]) => [label, String(metrics[key]?.total ?? 0)] as const);
  const period = `${day(report.periodStart)} to ${day(report.periodEnd)} (UTC)`;
  const url = `${consoleUrl.replace(/\/$/, "")}/growth/reports`;
  const footer =
    "You asked for scheduled Growth reports by email in NEXORA Console. Turn them off on the same page.";

  return {
    subject: report.title,
    text: [
      report.title,
      period,
      "",
      ...rows.map(([label, total]) => `${label}: ${total}`),
      "",
      `Open the report: ${url}`,
      "",
      footer,
    ].join("\n"),
    html: [
      '<div style="font-family:system-ui,sans-serif;max-width:32rem">',
      `<h1 style="font-size:1.25rem">${escapeHtml(report.title)}</h1>`,
      `<p>${period}</p>`,
      "<table>",
      ...rows.map(
        ([label, total]) =>
          `<tr><td style="padding:.25rem 1.5rem .25rem 0">${label}</td><td><strong>${total}</strong></td></tr>`,
      ),
      "</table>",
      `<p><a href="${escapeHtml(url)}">Open the report</a></p>`,
      `<p style="font-size:.8rem;color:#666">${footer}</p>`,
      "</div>",
    ].join(""),
  };
}
