import type { NextConfig } from "next"

const config: NextConfig = {
  output: process.env.PRIDE_STANDALONE === "1" ? "standalone" : undefined,
  allowedDevOrigins: ["127.0.0.1"],
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] }]
  },
}
export default config
