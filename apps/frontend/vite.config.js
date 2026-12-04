import process from 'node:process'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Identifies each production build. The app compares it with /version.json
// (served without cache) to offer "Nova versão disponível" after a deploy.
function appVersionPlugin(version) {
  return {
    name: 'naval-app-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command }) => {
  // Only production builds carry a version; dev and tests leave it empty (no checks).
  const appVersion = command === 'build' ? (process.env.APP_VERSION || Date.now().toString(36)) : ''

  return {
    plugins: [react(), appVersionPlugin(appVersion)],
    define: {
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion),
    },
    server: {
      proxy: {
        '/api': {
          // No Docker, API_PROXY_TARGET aponta para o container da API (http://api:3000).
          target: process.env.API_PROXY_TARGET || 'http://localhost:3000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      // Playwright specs run with `npm run test:e2e`, not Vitest.
      exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
    },
  }
})
