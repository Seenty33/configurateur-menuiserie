import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1100 },
  // En développement, l'API (Pages Functions) tourne via `npm run dev:api` sur le port 8788.
  server: { proxy: { '/api': 'http://localhost:8788' } },
});
