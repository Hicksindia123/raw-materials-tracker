import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Relative asset paths: the build works under any GitHub Pages repo path
  // (https://<user>.github.io/<repo>/) because HashRouter keeps every route on index.html.
  base: './',
  plugins: [react(), tailwindcss()],
  // Google Sign-In only works from the exact origins registered on the OAuth client,
  // so the dev server must be http://localhost:5173 and never silently pick another port.
  // COOP same-origin-allow-popups lets Google's sign-in pop-up (used when FedCM isn't
  // available) post the token back to this page. Without it Chrome logs
  // "Cross-Origin-Opener-Policy policy would block the window.postMessage call".
  server: { host: 'localhost', port: 5173, strictPort: true, headers: { 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups' } },
  preview: { host: 'localhost', port: 5173, strictPort: true, headers: { 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups' } },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
  },
})
