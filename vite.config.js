import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
  },
  server: { host: true, port: 5173 },
  test: { environment: 'node', include: ['tests/**/*.test.js'] },
});
