import type { NextConfig } from "next";

const config: NextConfig = {
  turbopack: { root: process.cwd() },
  distDir: process.env.NIGHTMARE_BUILD_DIR || ".next",
  experimental: { serverActions: { bodySizeLimit: "9mb" } },
  devIndicators: false,
  poweredByHeader: false,
  images: {
    qualities: [75, 85],
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/catalog/**" },
      { protocol: "http", hostname: "127.0.0.1", port: "54321", pathname: "/storage/v1/object/public/catalog/**" },
      { protocol: "https", hostname: "cdn.razorpay.com", pathname: "/**" }
    ]
  },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }
    ] }];
  }
};
export default config;

