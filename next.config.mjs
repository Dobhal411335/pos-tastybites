/** @type {import('next').NextConfig} */

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  // Intentionally no strict CSP yet — Sales/POS uses Socket.IO, inline styles, and rich editors.
  // Frame/MIME/referrer hardening only to avoid breaking floor terminals.
];

const productionHeaders =
  process.env.NODE_ENV === "production"
    ? [
        ...securityHeaders,
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]
    : securityHeaders;

const remotePatterns = [
  {
    protocol: "https",
    hostname: "res.cloudinary.com",
    pathname: "/**",
  },
  {
    protocol: "https",
    hostname: "images.unsplash.com",
    pathname: "/**",
  },
  {
    protocol: "https",
    hostname: "placehold.net",
    pathname: "/**",
  },
];

// Local/dev uploads and absolute localhost images used by Next/Image
if (process.env.NODE_ENV !== "production") {
  remotePatterns.push(
    { protocol: "http", hostname: "localhost", pathname: "/**" },
    { protocol: "http", hostname: "127.0.0.1", pathname: "/**" },
  );
}

const nextConfig = {
  experimental: {
    agentUpgrade: "security",
  },
  reactStrictMode: false,
  // Allow tablet / LAN access to the Next.js dev server (POS Wi‑Fi testing).
  allowedDevOrigins: [
    "192.168.29.104",
    "localhost",
    "127.0.0.1",
    "sales.localhost",
    "pos.localhost",
  ],
  // Keep pdfkit/exceljs/sharp outside the bundler so native binaries/assets resolve from real node_modules
  serverExternalPackages: ["pdfkit", "fontkit", "exceljs", "sharp"],
  outputFileTracingIncludes: {
    "/api/eod/pdf": ["./node_modules/pdfkit/js/data/**/*"],
    "/api/eod/email": ["./node_modules/pdfkit/js/data/**/*"],
    "/api/eod/excel": ["./node_modules/exceljs/**/*"],
  },
  images: {
    remotePatterns,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: productionHeaders,
      },
    ];
  },
};

export default nextConfig;
