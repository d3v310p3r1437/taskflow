import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security/headers";
import { NAV_REDIRECTS } from "./src/lib/navigation/redirects";

const nextConfig: NextConfig = {
  // Docker-д хөнгөн, бие даасан server.js гаргана (.next/standalone)
  output: "standalone",
  // X-Powered-By: Next.js-ийг нуух (OPS-005)
  poweredByHeader: false,
  // next dev would (re)create AGENTS.md with its generic agent block; CLAUDE.md is the project's only agent guide.
  agentRules: false,
  experimental: {
    serverActions: {
      // D-18: 6MB хэвээр. Том файл (баримт 20MB, файлын сан/видео 50MB) нь /api/uploads (stream).
      bodySizeLimit: "6mb",
    },
  },
  // PHASE6: merged pages → permanent redirects (src/lib/navigation/redirects.ts)
  async redirects() {
    return NAV_REDIRECTS.map((r) => ({ ...r, permanent: true }));
  },
  // OPS-005 / PLAT-005: бүх хариуд security header (src/lib/security/headers.ts)
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders(),
      },
    ];
  },
};

export default nextConfig;
