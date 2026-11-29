import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:4000' } },
  build: {
    // three.js is only pulled in by the lazily-loaded 3D scenes (login + dashboard)
    chunkSizeWarningLimit: 1200,
  },
});
