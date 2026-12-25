import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

/**
 * Content-Security-Policy for the published build (GitHub Pages can't send headers, so it's a
 * <meta> tag). Scripts may only come from this site and Google Sign-In; the page may only talk
 * to Google Sign-In and the Apps Script backend. So even injected code couldn't send the
 * sign-in token anywhere else. Google's required entries: developers.google.com/identity/gsi/web/guides/get-google-api-clientid#content_security_policy
 * Not applied in `npm run dev`, which needs inline scripts for hot reload.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "frame-src https://accounts.google.com/gsi/",
  "connect-src 'self' https://accounts.google.com/gsi/ https://script.google.com https://script.googleusercontent.com",
  "img-src 'self' data: https://*.googleusercontent.com",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

const contentSecurityPolicy = () => ({
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
})

// https://vite.dev/config/
export default defineConfig({
  // Relative asset paths: the build works under any GitHub Pages repo path
  // (https://<user>.github.io/<repo>/) because HashRouter keeps every route on index.html.
  base: './',
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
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
