import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  // GitHub Pages serves the site from /wc-redesign/; dev stays at the root.
  base: command === 'build' ? '/wc-redesign/' : '/',
  // The three.js devtools proxy serves this app from another port; keep HMR on Vite's own port
  // so its websocket never lands on the proxy's bridge socket.
  server: { port: 5180, strictPort: true, hmr: { clientPort: 5180 } },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 6000,
  },
}));
