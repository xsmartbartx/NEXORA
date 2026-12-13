import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { isClerkConfigured } from "@nexora/auth/config";
import { NextResponse } from "next/server";

/**
 * Protected-first (§6.1: account.onenexora.com is entirely a self-service
 * surface behind auth) — everything requires a session except sign-in/up.
 *
 * `clerkMiddleware()` throws at request time if the Clerk keys aren't real,
 * which would break every request while this repo still ships with
 * placeholder env vars. Skip Clerk entirely rather than let that surface as
 * a crash — this passthrough goes away automatically once real keys land.
 */
const isPublicRoute = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)"]);

export default isClerkConfigured()
  ? clerkMiddleware(async (auth, req) => {
      if (isPublicRoute(req)) return;
      // auth.protect() on its own sends a signed-out visitor to Clerk's hosted sign-in
      // (accounts.onenexora.com); NEXORA's own is this app's /sign-in, as for console. req.url is
      // the container's bind address behind the reverse proxy, so the way back is built from the
      // app's public URL.
      const accountUrl = process.env.NEXT_PUBLIC_ACCOUNT_URL ?? "https://account.onenexora.com";
      const returnTo = `${accountUrl}${req.nextUrl.pathname}${req.nextUrl.search}`;
      const unauthenticatedUrl = `${accountUrl}/sign-in?redirect_url=${encodeURIComponent(returnTo)}`;
      await auth.protect({ unauthenticatedUrl });
    })
  : () => NextResponse.next();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
