import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Dockerfile copies .next/standalone into the runtime image.
  output: "standalone",
  poweredByHeader: false,
};

export default nextConfig;
