import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "sharp", "tesseract.js"],
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  /** The app opens on the maintenance section. */
  async redirects() { return [{ source: "/", destination: "/visits", permanent: false }]; },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
        ],
      },
    ];
  },
};

export default config;
