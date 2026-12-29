import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const proxy = { '/api': 'http://127.0.0.1:4027' };
export default defineConfig({
  plugins: [react()],
  build: { target: 'es2023', assetsInlineLimit: 0 },
  server: { proxy },
  preview: { proxy },
  test: { environment: 'node' },
});
