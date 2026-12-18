import type { NextConfig } from 'next';

const config: NextConfig = {
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'] },
    },
  },
  serverExternalPackages: ['express', 'nodemailer', 'docx', 'latex-to-omml'],
  outputFileTracingIncludes: {
    '/api/*': ['./public/css/document.css', './data/shares.json', './node_modules/katex/dist/**', './node_modules/mathjax/unpacked/**'],
  },
  async rewrites() {
    return [{ source: '/send', destination: '/api/send' }];
  },
  async headers() {
    return [{ source: '/:path*', headers: [{ key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' }] }];
  },
};

export default config;
