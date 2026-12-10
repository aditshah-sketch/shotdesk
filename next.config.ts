import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This app lives in a subfolder of another project; pin the workspace root.
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  // Interface catalogues and capability files are read from disk at runtime.
  // The Postgres worker loads pg at runtime (not via an import), so ship it explicitly.
  outputFileTracingIncludes: {
    "/**": ["./src/lib/i18n/**/*.json", "./node_modules/{pg,pg-*,pgpass,postgres-array,postgres-bytea,postgres-date,postgres-interval,split2,xtend}/**"],
  },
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
