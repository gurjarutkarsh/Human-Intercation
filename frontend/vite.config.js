import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,                 // reachable from other devices on the network
    allowedHosts: true,         // allow ngrok / tunnel addresses
    proxy: {
      // The phone calls /api/... on the frontend; Vite forwards it to the backend on this laptop.
      // So only port 5173 needs to be reachable from other devices.
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});