import type { NextConfig } from "next";

/**
 * Dev-only origins that may load the app from a LAN/preview host.
 * Kept out of the committed defaults so a private IP doesn't ship to
 * production config — set DEV_ALLOWED_ORIGINS="192.168.1.103,.example.dev".
 */
const devAllowedOrigins = (process.env.DEV_ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  allowedDevOrigins: devAllowedOrigins.length > 0 ? devAllowedOrigins : undefined,
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "www.prothomalo.com",
      },
    ],
    unoptimized: true,
  },
  async headers() {
    return [
      {
        // CORS is owned by src/lib/cors.ts (per-route, origin-specific). Setting
        // Access-Control-Allow-Origin here used to override those decisions and
        // also fight vercel.json. Only security headers remain.
        source: "/api/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
};

export default nextConfig;
