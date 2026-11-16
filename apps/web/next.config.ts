import type { NextConfig } from 'next';

const API_URL = process.env.API_PUBLIC_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@connecta/ui', '@connecta/shared'],
  // O site fala com a API através de /api/... no mesmo endereço (localhost:3000),
  // para que o cookie de sessão funcione sem complicações.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/:path*` }];
  },
};

export default nextConfig;
