import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Preserves strict CSP in index.html for GitHub Pages and production builds,
      // while allowing Vite's /@vite/client and AI Studio's preview bridge during `vite dev`.
      {
        name: 'dev-csp-compat',
        apply: 'serve',
        transformIndexHtml(html: string): string {
          return html.replace(
            /<meta\s+http-equiv=["']Content-Security-Policy["'][\s\S]*?\/>/i,
            ''
          );
        },
      },
      // Copies static PWA directories and files into dist/ so both
      // production builds and GitHub Pages deployments resolve relative paths cleanly.
      {
        name: 'copy-static-pwa-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }

          const dirsToCopy = ['src/assets', 'data', 'icons', 'fonts'];
          for (const relDir of dirsToCopy) {
            const srcPath = path.resolve(__dirname, relDir);
            const destPath = path.resolve(distDir, relDir);
            if (fs.existsSync(srcPath)) {
              fs.cpSync(srcPath, destPath, {recursive: true, force: true});
            }
          }

          const filesToCopy = ['manifest.json', 'sw.js'];
          for (const relFile of filesToCopy) {
            const srcPath = path.resolve(__dirname, relFile);
            const destPath = path.resolve(distDir, relFile);
            if (fs.existsSync(srcPath)) {
              fs.copyFileSync(srcPath, destPath);
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
