import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // No images config needed — admin panel doesn't show external images.
  serverExternalPackages: ["better-sqlite3"],
};

export default nextConfig;
