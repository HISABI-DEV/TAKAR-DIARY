import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'assets/logo.png',
          'assets/mfs/bkash.png',
          'assets/mfs/nagad.png',
          'assets/mfs/rocket.png',
          'assets/aistudio/money_4471e0a0.png',
          'assets/aistudio/more_041c990e.png',
          'assets/aistudio/transaction-history_58d27f80.png',
          'assets/aistudio/3d-house_4f0620d7.png',
          'assets/aistudio/add-wallet_47cc2a34.png',
          'assets/aistudio/bill__1__9ec39f9f.png',
          'assets/aistudio/bill_f6b5d773.png',
          'assets/aistudio/cash-withdrawal_1c61cffe.png',
          'assets/aistudio/information-button_a1382a02.png',
          'assets/aistudio/insurance_872c4445.png',
          'assets/aistudio/report_33cbcdde.png',
          'assets/aistudio/scholarship_50a42429.png',
          'assets/aistudio/shopping-discount_7588c486.png',
          'assets/aistudio/sovapoti-images1_45427e45.png',
          'assets/aistudio/support_83f1ed2f.png',
          'assets/fonts/ShohidShafkatSamir.woff2',
          'assets/fonts/ShohidShafkatSamir.woff',
          'assets/fonts/ShohidShafkatSamir-Unicode.ttf',
          'assets/fonts/ShohidShafkatSamir-Unicode-Italic.ttf',
        ],
        manifest: {
          id: '/',
          name: 'টাকার ডায়েরি - TAKAR DIARY',
          short_name: 'টাকার ডায়েরি',
          description: 'ডিপ্লোমা ইঞ্জিনিয়ারিং শিক্ষার্থীদের ব্যক্তিগত ডিজিটাল হিসাবের খাতা',
          theme_color: '#F8FAFC',
          background_color: '#F8FAFC',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          lang: 'bn',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,ttf}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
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
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
              return 'firebase';
            }
            if (id.includes('node_modules/recharts')) {
              return 'charts';
            }
            if (id.includes('node_modules/jspdf') || id.includes('node_modules/html-to-image')) {
              return 'pdf';
            }
            return undefined;
          },
        },
      },
    },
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
