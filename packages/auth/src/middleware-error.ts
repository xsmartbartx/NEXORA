/**
 * Clerk's `auth()` throws this when the request never went through
 * `clerkMiddleware()`. Apps' proxy.ts matchers skip static-looking paths on
 * purpose (`.png`, `.js`, `.csv`, `.webmanifest`, …), so when such a file does
 * not exist Next.js renders the 404 page inside the root layout without any
 * middleware context. Code that only asks "who is this?" for optional UI can
 * treat that as signed out; anything that must know who the user is should
 * still fail.
 */
export function isMissingClerkMiddlewareError(error: unknown): boolean {
  return (
    error instanceof Error && error.message.includes("can't detect usage of clerkMiddleware()")
  );
}
