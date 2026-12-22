import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  webpack(config) {
    config.module.rules.unshift({ test: /globals\.css$/, enforce: "pre", use: ["@tailwindcss/turbopack"] });
    return config;
  },
  async headers() {
    return [
      {
        source: "/downloads/:file",
        headers: [{ key: "Content-Disposition", value: 'attachment; filename="GestorFinanceiro.apk"' }],
      },
    ];
  },
  serverExternalPackages: ["@electric-sql/pglite"],
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
