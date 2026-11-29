import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite (local embedded Postgres) ships WASM files and must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  devIndicators: false,
};

export default nextConfig;
