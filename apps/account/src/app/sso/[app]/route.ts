import { NextResponse } from "next/server";
import { auth, clerkClient, currentUser } from "@nexora/auth/server";
import { isValidHandoffState } from "@/lib/neurawall-handoff";
import { handoffUrl, isProductId, PRODUCTS } from "@/lib/product-handoff";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

// Signed-out visitors never reach this handler: proxy.ts sends them to sign-in and back here.
// NeuraWall has its own route (/sso/neurawall, a Clerk JWT template); a static segment wins.
export async function GET(request: Request, ctx: { params: Promise<{ app: string }> }) {
  const { app } = await ctx.params;
  if (!isProductId(app)) return new NextResponse("Not found.", { status: 404, headers: NO_STORE });

  // Optional: an app that sends its own nonce gets it back, signed into the token.
  const state = new URL(request.url).searchParams.get("state");
  if (state !== null && !isValidHandoffState(state))
    return new NextResponse("Invalid request.", { status: 400, headers: NO_STORE });

  const session = await auth();
  const user = session.isAuthenticated ? await currentUser() : null;
  if (!session.isAuthenticated || !user)
    return new NextResponse("Sign in first.", { status: 401, headers: NO_STORE });

  // Only a verified address is handed on: the app links accounts by it.
  const primary = user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId);
  const email =
    primary?.verification?.status === "verified" ? primary.emailAddress.toLowerCase() : null;
  if (!email)
    return new NextResponse("Verify your email address in your NEXORA account first.", {
      status: 403,
      headers: NO_STORE,
    });

  const orgName = session.orgId
    ? await clerkClient()
        .then((c) => c.organizations.getOrganization({ organizationId: session.orgId! }))
        .then(
          (o) => o.name,
          () => null,
        )
    : null;
  const url = handoffUrl(
    app,
    {
      id: user.id,
      email,
      name: user.fullName ?? user.firstName,
      orgId: session.orgId ?? null,
      orgName,
      orgRole: session.orgRole ?? null,
    },
    process.env,
    Date.now(),
    state ?? undefined,
  );
  if (!url)
    return new NextResponse(`NEXORA sign-in for ${PRODUCTS[app].name} is not set up yet.`, {
      status: 503,
      headers: NO_STORE,
    });
  return NextResponse.redirect(url, { status: 303, headers: NO_STORE });
}
