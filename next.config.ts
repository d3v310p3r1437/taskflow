import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Docker-д хөнгөн, бие даасан server.js гаргана (.next/standalone)
  output: "standalone",
  experimental: {
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },
};

export default nextConfig;
