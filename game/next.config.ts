import type { NextConfig } from "next";

// Endless money, to try the shop: with `next dev` and on a Vercel preview, never in production (app/city/game/profile.ts).
const testMoney = process.env.NODE_ENV === "development" || process.env.VERCEL_ENV === "preview";

const nextConfig: NextConfig = {
  env: { TEST_MONEY: testMoney ? "1" : "" },
  cacheComponents: true,
  partialPrefetching: true,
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
