import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // SPEC §12.0 rule 4 — no image optimizer, so a future `output: "export"` build works.
  images: { unoptimized: true },
  // lets the e2e server run beside `npm run dev` without fighting over .next
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["web-push", "@libsql/client", "libsql"],
  async headers() {
    return [
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
