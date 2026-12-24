import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['pdf-parse'],
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        // Nobody can show our pages inside theirs, to trick someone into a click.
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self), payment=()' },
      ],
    },
  ],
  // The old monthly plans page. There is one price now.
  redirects: async () => [
    { source: '/plans', destination: '/pricing', permanent: true },
  ],
};

export default nextConfig;
