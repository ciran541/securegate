import type { NextConfig } from "next";

/**
 * Where the browser's /api/* requests are forwarded during development.
 * The browser only ever talks to http://localhost:3000, so the API's refresh cookie
 * (Path=/api/v1/auth, SameSite=Strict) works exactly as it will behind Nginx in production.
 */
const apiInternalUrl = process.env.API_INTERNAL_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  // Next.js 16 defaults from create-next-app; both become standard in the next major version.
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiInternalUrl}/api/:path*` }];
  },
};

export default nextConfig;
