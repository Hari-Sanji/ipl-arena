import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const server = process.env.VITE_DEV_SERVER || 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': server,
      '/socket.io': { target: server, ws: true },
    },
  },
  build: {
    chunkSizeWarningLimit: 1200,
  },
});
