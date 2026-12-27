import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

// Which build this is: open pages compare it with the live one and reload after a deploy.
const buildId = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || `local-${Date.now()}`;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // No page uses Next's image service, so the app's own server doesn't run it. (On the live site the
  // same address is Vercel's own service, which answers whatever this says: 2026-12-26.)
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_BUILD_ID: buildId },
  // The plan's map of the site (docs/13, section 3) names these addresses; each lands on the page that does that job.
  async redirects() {
    return [
      { source: "/how-it-works", destination: "/guide", permanent: false },
      { source: "/settings", destination: "/profile", permanent: false },
      { source: "/levels", destination: "/#levels", permanent: false },
      { source: "/players", destination: "/#coaches", permanent: false },
      { source: "/coaches", destination: "/#coaches", permanent: false },
      // Samples that were taken down (2026-12-26): their batters moved as no person does.
      ...["pull", "front_on_pull", "front_on_drive", "no_ball", "no_bat", "low_fps", "session3d"].map((key) => ({ source: `/sample/${key}`, destination: "/sample", permanent: false })),
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/vendor/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // The batter's files: each is named by what is in it, so a changed one has a new name.
        source: "/art/batter/:file((?:.+)\\.bin)",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // Only the pose model files. "/models/:path*" also matched the /models pages, so browsers
        // kept a year-old page after every release.
        source: "/models/:file((?:.+)\\.(?:task|tflite))",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
