// Fonts, pictures and the van are all served from /public, so the page asks nothing of any other host.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  // voice notes: from here, and the one they just said
  "media-src 'self' blob:",
  "connect-src 'self' blob: data:",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  // only counts on https, so it does nothing on localhost
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=()" },
  // Production only: the dev server needs eval, and we frame it to check phone sizes.
  ...(process.env.NODE_ENV === "production"
    ? [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: CSP },
      ]
    : []),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  poweredByHeader: false,
  // always written into the build, so that the page and the server can never be about two kinds of money
  env: { NEXT_PUBLIC_MONEY: process.env.NEXT_PUBLIC_MONEY?.trim() || "practice" },
  // runs on the server only, as it is
  serverExternalPackages: ["@stellar/stellar-sdk"],
  // the pictures are the right size already, and a door that resizes anything for anybody is work for a stranger to give us
  images: { unoptimized: true },
  async headers() {
    // the heavy files keep for a week. Give one a new name when it changes.
    const KEEP = [{ key: "Cache-Control", value: "public, max-age=604800" }];
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/:path(fonts/.*|apps/.*|coin/.*|land/.*|things/.*|danfo-3d\\.glb|brand/.*)", headers: KEEP },
    ];
  },
};

export default nextConfig;
