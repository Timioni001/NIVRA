import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@nivra/sdk"],
  serverExternalPackages: ["postgres", "virtax"],
  poweredByHeader: false,
  agentRules: false,
};

export default config;
