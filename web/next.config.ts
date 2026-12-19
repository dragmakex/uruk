import type { NextConfig } from "next";

/**
 * The public landing site is a single statically prerendered page: no API,
 * no rewrites, nothing to proxy. The engine is reached through the `urukai`
 * binary (CLI/MCP), never through this site.
 */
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
};

export default nextConfig;
