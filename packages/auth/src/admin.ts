/** The slice of a Clerk user the staff check reads — kept structural so this file has no Clerk import. */
export interface AdminCandidate {
  id?: string;
  primaryEmailAddress?: {
    emailAddress: string;
    verification?: { status?: string | null } | null;
  } | null;
}

export function parseAdminAllowlist(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * The staff email for this user, or null if they aren't staff. The
 * primary address must be verified: an allowlisted address that Clerk
 * holds unverified (e.g. handed over by an OAuth provider that doesn't
 * vouch for it) proves nothing about who is signed in, and this check
 * gates every customer's data.
 */
export function adminEmailFor(
  user: AdminCandidate | null | undefined,
  allowlist: string[],
): string | null {
  const primary = user?.primaryEmailAddress;
  if (!primary || primary.verification?.status !== "verified") return null;
  const email = primary.emailAddress.toLowerCase();
  return allowlist.includes(email) ? email : null;
}

/**
 * The owner pin: the Clerk user IDs (NEXORA_OWNER_USER_IDS, comma-separated; normally one) that may
 * be staff. An email can be removed from one account and added to another, a user ID can't, so with
 * a pin set the allowlisted email only counts on the pinned account. Empty means no pin: the email
 * allowlist alone decides, as before.
 */
export function parseOwnerPin(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

/** The staff email for this user: a verified, allowlisted primary email on a pinned account. */
export function staffEmailFor(
  user: AdminCandidate | null | undefined,
  allowlist: string[],
  pin: string[],
): string | null {
  const email = adminEmailFor(user, allowlist);
  if (!email) return null;
  if (pin.length > 0 && !(user?.id && pin.includes(user.id))) return null;
  return email;
}
