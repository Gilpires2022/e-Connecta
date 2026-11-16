import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Porta fixa exigida pelo Tauri (src-tauri/tauri.conf.json, build.devUrl).
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
});
