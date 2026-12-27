import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: process.platform === 'win32' ? undefined : 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  async redirects() {
    return [
      { source: '/author/publications', destination: '/author/books', permanent: false },
      { source: '/library', destination: '/me/library', permanent: false },
      { source: '/resales', destination: '/me/library/resales', permanent: false },
      { source: '/wallet', destination: '/me/wallet', permanent: false },
      { source: '/payments/orders', destination: '/me/wallet/orders', permanent: false },
      { source: '/messages', destination: '/me/messages', permanent: false },
      { source: '/notifications', destination: '/me/notifications', permanent: false },
      { source: '/account', destination: '/me/settings', permanent: false },
      { source: '/exchange', destination: '/resale-market', permanent: false },
      { source: '/payments/earnings', destination: '/author/earnings', permanent: false },
      { source: '/review/licences', destination: '/admin/reviews', permanent: false },
      { source: '/account/:path*', destination: '/me/settings', permanent: false }
    ];
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }
      ]
    }];
  }
};

export default nextConfig;
