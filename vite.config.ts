import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const upstream = 'https://raw.githubusercontent.com/Ashfaq-Riyaldeen/job-finder';
export default defineConfig({
  plugins: [react()],
  server: { proxy: {
    '/data/revision': { target: 'https://api.github.com', changeOrigin: true, rewrite: p => p.replace('/data/revision', '/repos/Ashfaq-Riyaldeen/job-finder/git/ref/heads/job-data') },
    '/data': { target: upstream, changeOrigin: true, rewrite: p => p.replace(/^\/data/, '') },
  } },
  test: { include: ['tests/**/*.test.{mjs,tsx}'], environment: 'node' },
});
