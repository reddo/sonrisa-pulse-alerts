import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolveServiceUrls } from '@sonrisa/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

export default defineConfig(({ mode }) => {
  const rootEnv = loadEnv(mode, repoRoot, '');
  const appEnv = loadEnv(mode, __dirname, '');
  const mergedEnv = { ...rootEnv, ...appEnv, ...process.env };

  const { webPort, apiBaseUrl } = resolveServiceUrls(mergedEnv);
  const apiTarget =
    (mergedEnv.VITE_API_BASE_URL && mergedEnv.VITE_API_BASE_URL.trim()) || apiBaseUrl;

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: webPort,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
