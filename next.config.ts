import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingExcludes: {
    "/*": ["./var/cache/**/*", "./var/data/**/*"],
  },
};

export default nextConfig;
