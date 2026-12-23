import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'generate-sw-precache',
        configureServer(server) {
          server.middlewares.use('/sw-precache.json', (_req, res) => {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(
              JSON.stringify(
                [
                  '/',
                  '/index.html',
                  '/manifest.webmanifest',
                  '/icon.svg',
                  '/icons/icon-192.png',
                  '/icons/icon-512.png',
                  '/icons/icon-maskable-512.png',
                  '/icons/apple-touch-icon.png',
                ],
                null,
                2,
              ),
            );
          });
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(rootDir, 'dist');
          if (!fs.existsSync(distDir)) return;
          const urls = new Set<string>([
            '/',
            '/index.html',
            '/manifest.webmanifest',
            '/icon.svg',
            '/icons/icon-192.png',
            '/icons/icon-512.png',
            '/icons/icon-maskable-512.png',
            '/icons/apple-touch-icon.png',
          ]);
          const walk = (dir: string) => {
            for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
              if (entry.name.startsWith('.')) continue;
              const full = path.join(dir, entry.name);
              if (entry.isDirectory()) {
                walk(full);
              } else {
                const rel = '/' + path.relative(distDir, full).replace(/\\/g, '/');
                if (
                  rel !== '/sw.js' &&
                  rel !== '/sw-precache.json' &&
                  !rel.startsWith('/assets/aistudio/') &&
                  !rel.endsWith('.map')
                ) {
                  urls.add(rel);
                }
              }
            }
          };
          walk(distDir);
          fs.writeFileSync(
            path.join(distDir, 'sw-precache.json'),
            JSON.stringify(Array.from(urls), null, 2),
          );
          const swPath = path.join(distDir, 'sw.js');
          if (fs.existsSync(swPath)) {
            const stamp = Date.now().toString(36);
            const swSrc = fs.readFileSync(swPath, 'utf8')
              .replace(/const SW_VERSION = "[^"]+";/, `const SW_VERSION = "gge-sw-${stamp}";`)
              .replace(/const SHELL_CACHE = "[^"]+";/, `const SHELL_CACHE = "gge-shell-${stamp}";`)
              .replace(/const RUNTIME_CACHE = "[^"]+";/, `const RUNTIME_CACHE = "gge-runtime-${stamp}";`);
            fs.writeFileSync(swPath, swSrc);
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
