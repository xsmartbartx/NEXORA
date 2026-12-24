import { createHmac, randomUUID } from "node:crypto";

/**
 * NEXORA sign-in for the apps that keep their own accounts (CSPM, AUREX, Prism, OmniFlow).
 *
 * A signed-in NEXORA user who opens /sso/<app> is sent to that app with a short-lived,
 * one-time HS256 token; the app verifies it with its own shared secret, links or creates the
 * account for that verified email, and starts its own session. Each app has its own secret
 * and its own fixed address (never one from the request, so this is no open redirect), and
 * the token names the app it is for (`aud`), so a token for one app is useless at another.
 * The apps' own password sign-in stays as the break-glass way in.
 */
export type ProductId = "cspm" | "aurex" | "prism" | "omniflow";

interface Product {
  name: string;
  secretEnv: string;
  urlEnv: string;
  defaultUrl: string;
  path: string;
}

export const PRODUCTS: Record<ProductId, Product> = {
  cspm: {
    name: "NEXORA CSPM",
    secretEnv: "CSPM_SSO_SECRET",
    urlEnv: "CSPM_API_URL",
    defaultUrl: "https://api.cspm.onenexora.com",
    path: "/api/auth/sso",
  },
  aurex: {
    name: "AUREX",
    secretEnv: "AUREX_SSO_SECRET",
    urlEnv: "AUREX_URL",
    defaultUrl: "https://aurex.onenexora.com",
    path: "/api/v1/auth/nexora",
  },
  prism: {
    name: "Prism",
    secretEnv: "PRISM_SSO_SECRET",
    urlEnv: "PRISM_URL",
    defaultUrl: "https://prism.onenexora.com",
    path: "/api/v1/auth/nexora",
  },
  // OmniFlow opens the organization's own workspace, which is what puts it on the plan bought here.
  omniflow: {
    name: "OmniFlow",
    secretEnv: "OMNIFLOW_SSO_SECRET",
    urlEnv: "OMNIFLOW_URL",
    defaultUrl: "https://omniflow.onenexora.com",
    path: "/v1/auth/nexora",
  },
};

export function isProductId(v: string): v is ProductId {
  return Object.hasOwn(PRODUCTS, v);
}

export interface HandoffUser {
  id: string;
  /** A verified address: the apps trust it and link accounts by it. */
  email: string;
  name?: string | null;
  orgId?: string | null;
  orgName?: string | null;
  orgRole?: string | null;
}

/** Apps that sort people into organizations get the active NEXORA one, or a personal one. */
function orgOf(u: HandoffUser) {
  if (u.orgId)
    return {
      org: u.orgId,
      orgName: u.orgName ?? undefined,
      role: u.orgRole === "org:admin" ? "admin" : "viewer",
    };
  return {
    org: `personal_${u.id}`,
    orgName: u.name ? `${u.name} (personal)` : "Personal",
    role: "admin",
  };
}

const b64u = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");

export function createHandoffToken(
  app: ProductId,
  secret: string,
  u: HandoffUser,
  now = Date.now(),
  ttl = 120,
  state?: string,
): string {
  if (secret.length < 32) throw new Error("secret must be at least 32 characters");
  if (!u.id || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u.email))
    throw new Error("user needs an id and a valid email");
  const iat = Math.floor(now / 1000);
  const head = b64u({ alg: "HS256", typ: "JWT" });
  const body = b64u({
    sub: u.id,
    email: u.email,
    name: u.name ?? undefined,
    ...orgOf(u),
    aud: app,
    iss: "https://account.onenexora.com",
    jti: randomUUID(),
    iat,
    exp: iat + ttl,
    state,
  });
  const sig = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

/**
 * Where to send the user, or null when this app's NEXORA sign-in is not set up on this server.
 * `state` is the app's own random nonce (already checked with isValidHandoffState): it is signed
 * into the token and echoed in the URL, so the app can match both to the browser that asked.
 */
export function handoffUrl(
  app: ProductId,
  u: HandoffUser,
  env: Record<string, string | undefined> = process.env,
  now = Date.now(),
  state?: string,
): string | null {
  const p = PRODUCTS[app];
  const secret = env[p.secretEnv];
  if (!secret || secret.length < 32) return null;
  const origin = new URL(env[p.urlEnv] || p.defaultUrl).origin;
  const token = createHandoffToken(app, secret, u, now, undefined, state);
  return `${origin}${p.path}?token=${token}${state === undefined ? "" : `&state=${state}`}`;
}
