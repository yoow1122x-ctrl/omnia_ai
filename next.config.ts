import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  distDir: process.env.NEXT_DIST_DIR || (process.env.NODE_ENV === "development" ? ".next-dev" : ".next"),
  serverExternalPackages: ["esbuild"],
  experimental: { optimizePackageImports: ["lucide-react"] },
};

export default nextConfig;