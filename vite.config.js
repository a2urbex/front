import { fileURLToPath } from 'url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'



export default defineConfig({
  plugins: [
    vue({reactivityTransform: true,}),
    VitePWA({ 
      // 'prompt' : pas de rechargement automatique quand une nouvelle version prend la main (cf. main.js)
      registerType: 'prompt',
      workbox: {
        cleanupOutdatedCaches: true,
        sourcemap: true,
      },
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'sw.js',
      manifest: {
        'name': 'a2urbex',
        'short_name': 'a2urbex',
        'start_url': '/',
        'display': 'standalone',
        'background_color': '#000000',
        'theme_color': '#000000',
        'icons': [
          {
            'src': './logox192.png',
            'sizes': '192x192',
            'type': 'image/png'
          }
        ],
        'dir': 'ltr',
        'description': 'Simple solution to centralize locations, with comments, status, categories, filters, and more...',
        'lang': 'en',
        'orientation': 'portrait',
        'categories': [
          'health',
          'navigation',
          'productivity',
          'social',
          'sports',
          'travel',
          'utilities'
        ],
        'display_override': [
          'standalone',
          'fullscreen',
          'minimal-ui',
          'window-controls-overlay',
          'browser'
        ],
        'shortcuts': [
          {
            'name': 'Locations',
            'url': '/locations',
            'description': 'Locations'
          }
        ]
      }
   })
  ],
  // VITE_API_BASE_URL=/api en local : marche par localhost comme par l'adresse du réseau, même si elle change
  server: {
    proxy: { '/api': { target: 'http://localhost:3000', rewrite: (path) => path.replace(/^\/api/, '') } },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
