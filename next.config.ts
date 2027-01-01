import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: false,
  images: {
    // The optimizer's quality whitelist (Next 16 default is [75] only).
    // The hero photo ships quality 70 and the footer band 55 — both were
    // silently coerced to 75 (and hand-requested q=70/q=55 URLs 400'd)
    // until they were registered here.
    qualities: [55, 70, 75],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.public.blob.vercel-storage.com",
        pathname: "/product-images/**",
        search: "",
      },
    ],
  },
};

export default nextConfig;
