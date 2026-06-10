/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // IMPORTANT: Do NOT use the `env` block here for ANTHROPIC_* / DATABASE_URL / etc.
  // The `env` block bakes values at BUILD time. If Next loads next.config.js before
  // it loads .env.local, the baked value is `undefined`, which then overrides the
  // runtime process.env. Server-side API routes read process.env directly anyway,
  // so the `env` block isn't needed for them.

  // Keep heavy server-only document parsers OUT of webpack's bundling.
  // pdf-parse runs test code at module-load time and breaks Next.js dev compile if bundled.
  experimental: {
    serverComponentsExternalPackages: ['pdf-parse', 'mammoth', 'pg', '@anthropic-ai/sdk', 'puppeteer-core', '@sparticuz/chromium', 'xlsx'],
  },
}

module.exports = nextConfig
