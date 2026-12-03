import { createHash, randomBytes } from "node:crypto";

const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Generate a high-entropy opaque token and the only representation stored in Postgres. */
export function createAttributionToken(): { token: string; tokenHash: string } {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  return { token, tokenHash: hashAttributionToken(token) };
}

/** Hash a well-formed token for lookup; callers must never persist the raw token. */
export function hashAttributionToken(token: string): string {
  if (!TOKEN_PATTERN.test(token)) {
    throw new Error("Attribution token has an invalid format");
  }
  return createHash("sha256").update(token, "utf8").digest("hex");
}
