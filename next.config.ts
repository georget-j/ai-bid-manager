import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['pdf-parse'],
  // The old monthly plans page. There is one price now.
  redirects: async () => [
    { source: '/plans', destination: '/pricing', permanent: true },
  ],
};

export default nextConfig;
