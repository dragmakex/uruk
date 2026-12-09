import type { NextConfig } from "next";

/**
 * Where the Rust API listens. Server-side fetches hit it directly; the
 * browser always talks to the same-origin `/api` path, which `next dev`
 * rewrites here. In production a reverse proxy routes `/api` to the Rust
 * service before requests ever reach Next (docs/WEB.md), so this rewrite is
 * only a fallback for running `next start` without a proxy.
 */
const apiOrigin = process.env.URUK_API_URL ?? "http://127.0.0.1:7913";

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 31536000,
    deviceSizes: [360, 480, 640, 768, 1024, 1440, 2048, 3840],
    imageSizes: [192, 256, 384, 512],
  },
  experimental: {
    optimizePackageImports: ["framer-motion"],
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
