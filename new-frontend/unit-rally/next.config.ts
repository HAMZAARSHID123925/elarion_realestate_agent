import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Preserve the repository's founder-approved instructions during next dev.
  agentRules: false,
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
