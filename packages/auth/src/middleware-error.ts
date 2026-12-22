/**
 * True for the error Clerk's `auth()` throws when the request never passed through
 * `clerkMiddleware()`. The proxy matchers skip static-asset paths (`*.png`, `*.css`, …), so a
 * request for a missing asset such as `/apple-touch-icon.png` renders the not-found page inside
 * the root layout without the middleware having run. A non-throwing check like `isAdmin` treats
 * that as "not signed in" rather than turning the 404 into a 500.
 */
export function isMissingClerkMiddlewareError(error: unknown): boolean {
  return (
    error instanceof Error && error.message.includes("can't detect usage of clerkMiddleware()")
  );
}
