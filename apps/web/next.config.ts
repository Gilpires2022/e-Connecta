import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@connecta/ui', '@connecta/shared'],
};

export default nextConfig;
