import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const port = Number(process.env.MEMOIVY_DEV_PORT || 15173);
export default defineConfig({ root: 'frontend', base: './', plugins: [react()], server: { host: '127.0.0.1', port, strictPort: true }, build: { outDir: 'dist', emptyOutDir: true, cssCodeSplit: false } });
