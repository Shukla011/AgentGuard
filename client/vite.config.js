import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [tailwindcss()],
  server: { proxy: { '/api': 'http://127.0.0.1:4173' } },
  build: { rollupOptions: { output: { manualChunks: { charts: ['recharts'] } } } },
});
