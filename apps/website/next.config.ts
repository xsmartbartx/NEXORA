import path from "node:path";
import type { NextConfig } from "next";
import { getPublicProducts } from "@nexora/registry";

// docs/NEXORA-PLATFORM-ARCHITECTURE.md §8.1 lists /status as a redirect to
// status.onenexora.com and /developers in the apex IA; both live on their own hosts.
// §8.1 doesn't say permanent, so these are temporary (307).
const STATUS_URL = (process.env.NEXT_PUBLIC_STATUS_URL || "https://status.onenexora.com").replace(
  /\/$/,
  "",
);
const DEVELOPERS_URL = (
  process.env.NEXT_PUBLIC_DEVELOPERS_URL || "https://developers.onenexora.com"
).replace(/\/$/, "");

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  async redirects() {
    return [
      // Every public product has its page at /<path> (ADR-0018); the old
      // /products/<slug> URLs move there for good (308). Linegist keeps the
      // slug "sentinel", so /products/sentinel goes to /linegist.
      ...getPublicProducts().flatMap((product) =>
        [...new Set([product.slug, product.path])].map((segment) => ({
          source: `/products/${segment}`,
          destination: `/${product.path}`,
          permanent: true,
        })),
      ),
      { source: "/status", destination: STATUS_URL, permanent: false },
      { source: "/developers", destination: DEVELOPERS_URL, permanent: false },
      // Short addresses people type or guess; the pages live under /legal.
      { source: "/privacy", destination: "/legal/privacy", permanent: false },
      { source: "/terms", destination: "/legal/terms", permanent: false },
      { source: "/security", destination: "/legal/security", permanent: false },
    ];
  },
  // Docker (infrastructure/docker): a self-contained server.js plus only
  // the node_modules this app actually needs, traced from the monorepo
  // root rather than this app's own directory so workspace packages
  // resolve correctly. See infrastructure/docker/README.md.
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../.."),
};

export default nextConfig;
