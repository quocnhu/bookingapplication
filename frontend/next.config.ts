import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      // Google and browsers probe these legacy paths directly. Serve the
      // same square company-logo PNG as /site-icon instead of a 404.
      { source: "/favicon.ico", destination: "/site-icon?size=192" },
      { source: "/apple-touch-icon.png", destination: "/site-icon?size=192" },
      {
        source: "/apple-touch-icon-precomposed.png",
        destination: "/site-icon?size=192",
      },
    ];
  },
};

export default nextConfig;
