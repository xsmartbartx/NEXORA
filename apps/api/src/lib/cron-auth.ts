import { timingSafeEqual } from "node:crypto";

/** Constant-time comparison for a bearer token supplied by a trusted cron provider. */
export function isAuthorizedCronRequest(
  authorizationHeader: string | null,
  configuredSecret: string | undefined,
): boolean {
  if (!configuredSecret || configuredSecret.length < 32 || !authorizationHeader) return false;
  const prefix = "Bearer ";
  if (!authorizationHeader.startsWith(prefix)) return false;
  const supplied = Buffer.from(authorizationHeader.slice(prefix.length), "utf8");
  const expected = Buffer.from(configuredSecret, "utf8");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
