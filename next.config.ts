import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Playwright suite runs its own dev server in a separate build folder so it
  // can run alongside `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The dev tools badge sits over buttons near the bottom-left; the e2e and video runs turn it off.
  ...(process.env.NEXT_DEV_INDICATORS === "off" ? { devIndicators: false as const } : {}),
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
