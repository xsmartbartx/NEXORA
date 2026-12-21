/**
 * Provider-neutral organisation role policy helpers.
 *
 * Keep role comparison explicit: callers must enumerate the roles that
 * are allowed for a sensitive operation rather than relying on UI state.
 */
export function hasOrgRole(
  role: string | null | undefined,
  allowedRoles: readonly string[],
): boolean {
  return typeof role === "string" && role.length > 0 && allowedRoles.includes(role);
}
