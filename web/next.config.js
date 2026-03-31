/** @type {import('next').NextConfig} */
const nextConfig = {
  // X-Powered-By 헤더 제거 (보안 강화)
  poweredByHeader: false,

  // gzip/brotli 압축 활성화
  compress: true,

  // 외부 이미지 허용 도메인 + 최신 포맷
  images: {
    domains: ["lh3.googleusercontent.com"],
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 86400,
  },

  // 환경변수 (클라이언트 노출 허용)
  env: {
    NEXT_PUBLIC_URL: process.env.NEXT_PUBLIC_URL,
    NEXT_PUBLIC_ADSENSE_ID: process.env.NEXT_PUBLIC_ADSENSE_ID,
  },

  // 보안 및 캐시 HTTP 헤더
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // 정적 에셋 장기 캐시 (og-image.png, favicon 등)
        source: "/(.*)\\.(png|jpg|jpeg|gif|ico|svg|woff2|woff)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
