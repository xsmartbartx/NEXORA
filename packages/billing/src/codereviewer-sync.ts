import { createHmac } from "node:crypto";

export type CodeReviewerPlanId = "free" | "pro" | "team";

/**
 * Core owns the CodeReviewer subscription of an organisation; CodeReviewer
 * enforces review quotas from its own database (ADR-0015, phase 2) and is told
 * the plan like every other product (`product-sync.ts`). This file holds what is
 * CodeReviewer's own: linking a GitHub account to an organisation. Same access
 * rule as Core's own entitlements: only `active` and `trialing` are paid.
 */
export function codereviewerPlanFor(tier: string, status: string): CodeReviewerPlanId {
  if (status !== "active" && status !== "trialing") return "free";
  return tier === "pro" || tier === "team" ? tier : "free";
}

/**
 * `HMAC-SHA256(secret, "<prefix><unix-seconds>.<body>")`, hex. Plan updates
 * (`product-sync.ts`) use no prefix and link grants `link.`, so one can never be
 * replayed as the other.
 */
export function signCodeReviewer(
  secret: string,
  timestamp: number,
  body: string,
  prefix: "" | "link." = "",
): string {
  return createHmac("sha256", secret).update(`${prefix}${timestamp}.${body}`).digest("hex");
}

export function codereviewerUrl(): string {
  return (process.env.CODEREVIEWER_URL || "https://codereviewer.onenexora.com").replace(/\/$/, "");
}

export function isCodeReviewerSyncConfigured(): boolean {
  return Boolean(process.env.CODEREVIEWER_SYNC_SECRET);
}

export interface CodeReviewerLinkGrant {
  orgId: string;
  orgName: string;
  accountId: string;
  nonce: string;
  planId: CodeReviewerPlanId;
}

/**
 * The URL that hands an organisation admin's consent back to CodeReviewer, which
 * links the GitHub account only if the nonce matches the request that browser
 * started there (see CodeReviewer's src/lib/nexora/link.ts). The destination is
 * the configured CodeReviewer origin, never a caller-supplied URL.
 */
export function codereviewerLinkUrl(
  grant: CodeReviewerLinkGrant,
  now: number = Date.now(),
): string {
  const secret = process.env.CODEREVIEWER_SYNC_SECRET;
  if (!secret) throw new Error("CodeReviewer linking is not configured.");
  const body = JSON.stringify({
    org_id: grant.orgId,
    org_name: grant.orgName,
    account_id: grant.accountId,
    nonce: grant.nonce,
    plan_id: grant.planId,
  });
  const timestamp = Math.floor(now / 1000);
  const params = new URLSearchParams({
    grant: Buffer.from(body).toString("base64url"),
    ts: String(timestamp),
    sig: signCodeReviewer(secret, timestamp, body, "link."),
  });
  return `${codereviewerUrl()}/api/nexora/link/complete?${params}`;
}
