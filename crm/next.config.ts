import type { NextConfig } from "next";

const produccion = process.env.NODE_ENV === "production";

// En Machea el CRM se sirve en www.machea.co/crm a través de un rewrite del proyecto del
// formulario (multi-zones): CRM_BASE_PATH=/crm y CRM_ORIGENES=www.machea.co. En local
// (pnpm dev) no hace falta ninguno de los dos.
const basePath = process.env.CRM_BASE_PATH || undefined;
const origenes = (process.env.CRM_ORIGENES ?? "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const politica = [
  "default-src 'self'",
  // Next inserta scripts en línea para hidratar la página.
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  // Solo el propio CRM: Machi abre sus pantallas en una ventana al lado de la charla. Ningún otro sitio puede incrustarlas.
  "frame-ancestors 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join("; ");

// Las páginas públicas de los formularios (/f/*): se pueden incrustar en el sitio de cada empresa (frame-ancestors) y
// mostrar su logo desde cualquier https (img-src). Nada más se relaja: siguen sin poder cargar scripts de otros sitios.
const politicaFormularios = politica.replace("img-src 'self' data: blob:", "img-src 'self' data: blob: https:").replace("frame-ancestors 'self'", "frame-ancestors *");

// El catálogo (/c/*), las páginas de proyecto (/p/*) y la pantalla de Marca muestran la tipografía de la empresa, que sale
// de Google Fonts (solo de la lista de src/crm/catalogo/tipografias.ts): se abre para sus estilos y sus archivos de fuente.
const politicaConFuentes = politica
  .replace("style-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com")
  .replace("font-src 'self' data:", "font-src 'self' data: https://fonts.gstatic.com");

// El píxel de Meta de la empresa, solo en las páginas públicas donde alguien deja sus datos (/f, /p y /c).
const conPixel = (p: string) =>
  p
    .replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline' https://connect.facebook.net")
    .replace("img-src 'self' data: blob:", "img-src 'self' data: blob: https://www.facebook.com")
    .replace("connect-src 'self'", "connect-src 'self' https://www.facebook.com https://connect.facebook.net");

const config: NextConfig = {
  basePath,
  // Para las direcciones que arma el navegador a mano (por ejemplo el audio de una llamada): Next no les pone el basePath.
  env: { NEXT_PUBLIC_BASE_PATH: basePath ?? "" },
  // PGlite carga su WebAssembly desde node_modules; si se empaqueta, no lo encuentra.
  serverExternalPackages: ["@electric-sql/pglite"],
  experimental: {
    // Volver a una pantalla vista hace menos de 30 s es instantáneo. Guardar algo borra esta memoria, así que lo propio nunca sale viejo.
    staleTimes: { dynamic: 30, static: 30 },
    serverActions: {
      // El archivo de proyectos (hasta 5 MB) y las fotos (hasta 8 MB) llegan por server actions: el tope de Next es 1 MB.
      bodySizeLimit: "10mb",
      // Detrás del rewrite, el Origin (www.machea.co) no coincide con el Host del despliegue del CRM.
      ...(origenes.length ? { allowedOrigins: origenes } : {}),
    },
  },
  async headers() {
    const comunes = [
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      // Solo por https: el navegador se acuerda y no vuelve a intentar http (Vercel ya sirve todo por https).
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    ];
    return [
      // Todo menos los formularios públicos, el catálogo y las páginas de proyecto, y la pantalla de Marca (esas llevan
      // la tipografía de la empresa y tienen su propia regla abajo): sin poder incrustarse en otros sitios.
      {
        source: "/:ruta((?!f/|c/|p/|formularios/marca).*)",
        headers: produccion ? [...comunes, { key: "X-Frame-Options", value: "SAMEORIGIN" }, { key: "Content-Security-Policy", value: politica }] : comunes,
      },
      {
        source: "/:ruta(c/.*|p/.*)",
        headers: produccion ? [...comunes, { key: "X-Frame-Options", value: "SAMEORIGIN" }, { key: "Content-Security-Policy", value: conPixel(politicaConFuentes) }] : comunes,
      },
      {
        source: "/formularios/marca",
        headers: produccion ? [...comunes, { key: "X-Frame-Options", value: "SAMEORIGIN" }, { key: "Content-Security-Policy", value: politicaConFuentes }] : comunes,
      },
      {
        source: "/f/:slug",
        headers: produccion ? [...comunes, { key: "Content-Security-Policy", value: conPixel(politicaFormularios) }] : comunes,
      },
    ];
  },
};

export default config;
