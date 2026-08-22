import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["dph.db3000.cz"],
  serverExternalPackages: ["pg", "sharp"],
  transpilePackages: ["heic-to"],
  experimental: {
    proxyClientMaxBodySize: "200mb",
    serverActions: {
      bodySizeLimit: "200mb",
    },
  },
};

export default nextConfig;
