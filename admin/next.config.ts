import path from "node:path";
import type { NextConfig } from "next";

// The admin console talks to the same Go API as the student site. Proxying /api/v1/*
// through this app keeps the httpOnly auth cookies first-party on the admin domain.
const rawApiOrigin =
  process.env.API_INTERNAL_URL || (process.env.VERCEL ? "" : "http://localhost:8080");
const apiOrigin = rawApiOrigin.replace(/\/$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname, ".."),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Admin pages are private: keep them out of search engines and frames.
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  async rewrites() {
    if (!apiOrigin) return [];
    return [{ source: "/api/v1/:path*", destination: `${apiOrigin}/api/v1/:path*` }];
  },
};

export default nextConfig;
