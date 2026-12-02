import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: process.env.PORT ? Number(process.env.PORT) : 5173,
    strictPort: true,
    // El login llama a /api/... en su mismo dominio (cookie de sesión de primera parte). En local se
    // reenvía al backend; en producción lo hace Vercel (vercel.json, "rewrites"). Solo hace falta con
    // VITE_AUTH_PROVEEDOR=api; el proveedor de prueba no usa la red.
    proxy: {
      '^/api/(cuentas|sesion|clave)(/.*)?$': {
        target: process.env.MACHEA_API_LOCAL || 'http://127.0.0.1:8100',
        changeOrigin: false,
      },
      // El CRM en el mismo sitio, como en producción (vercel.json): /crm, y las páginas públicas de cada empresa
      // (/p/<proyecto>, /c/<catálogo>), que allá viven en /crm/p y /crm/c. El CRM corre con CRM_BASE_PATH=/crm.
      // Así el quiz (?fuente=crm) llama a /crm/api/quiz/... sin salir de su origen.
      // ws: el CRM en `next dev` no hidrata sin su websocket de recarga.
      '^/crm(/.*)?$': { target: process.env.CRM_LOCAL || 'http://127.0.0.1:3123', changeOrigin: false, ws: true },
      '^/(p|c)/[a-z0-9-]+/?$': {
        target: process.env.CRM_LOCAL || 'http://127.0.0.1:3123',
        changeOrigin: false,
        rewrite: (ruta: string) => `/crm${ruta}`,
      },
    },
  },
  build: {
    rollupOptions: {
      // index.html es la landing plana (src/landing/: CSS y JS sueltos, sin librerías);
      // anterior.html conserva la landing React de GO FEST en /anterior.html.
      // acceso/, acceso/nueva-clave/ e inicio/ son el login (src/auth/ + src/paginas/; ver design/login/).
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        anterior: fileURLToPath(new URL('./anterior.html', import.meta.url)),
        acceso: fileURLToPath(new URL('./acceso/index.html', import.meta.url)),
        nuevaClave: fileURLToPath(new URL('./acceso/nueva-clave/index.html', import.meta.url)),
        inicio: fileURLToPath(new URL('./inicio/index.html', import.meta.url)),
      },
    },
  },
})
