import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // App nội bộ: mọi trang đều phụ thuộc phiên đăng nhập (cookies) nên không bật
  // cacheComponents/partialPrefetching — giữ mô hình render động đơn giản.
  serverExternalPackages: ["unpdf", "mammoth"],
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**.supabase.co" }],
  },
};

export default nextConfig;
