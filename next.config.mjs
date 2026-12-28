/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    formats: ["image/avif", "image/webp"],
    imageSizes: [256, 384],
    deviceSizes: [640, 900],
    minimumCacheTTL: 60 * 60 * 24 * 31,
  },
};

export default nextConfig;
