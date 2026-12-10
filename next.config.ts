import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This app lives in a subfolder of another project; pin the workspace root.
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
};

export default nextConfig;
