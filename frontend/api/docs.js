// Documentación interna de Machea detrás de clave: https://www.machea.co/docs
//
// Cómo funciona
//  - Los archivos viven en `frontend/docs-privado/` (NO en `public/`), así que Vercel nunca los
//    sirve por su cuenta: solo salen por esta función, y solo con la cookie de sesión.
//  - `vercel.json` manda `/docs` y `/docs/*` aquí (`?r=<ruta>`).
//  - La clave es la variable de entorno `DOCS_CLAVE` (mínimo 12 caracteres). Sin ella la función
//    NO sirve nada (falla cerrado) y muestra un aviso.
//  - La sesión es una cookie firmada (HMAC-SHA256) que vence a los 7 días. Cambiar `DOCS_CLAVE`
//    cierra todas las sesiones abiertas.
//
// No guarda nada en disco ni en base de datos y no usa dependencias.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const COOKIE = 'machea_docs';
const DURACION_S = 7 * 24 * 3600;
const MIN_CLAVE = 12;
const MAX_CUERPO = 4096;
const INTENTOS_MAX = 8;
const VENTANA_MS = 10 * 60 * 1000;

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
};

const CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
  "font-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; " +
  "base-uri 'self'; object-src 'none'; frame-ancestors 'none'";

const fallos = new Map(); // ip -> [marcas de tiempo]; vive por instancia, es un freno, no la defensa principal.

export function claveConfigurada(env = process.env) {
  const c = env.DOCS_CLAVE;
  return typeof c === 'string' && c.length >= MIN_CLAVE ? c : null;
}

function llaveDeFirma(clave) {
  return createHmac('sha256', 'machea-docs|v1').update(clave).digest();
}

export function crearSesion(clave, ahoraS = Math.floor(Date.now() / 1000)) {
  const vence = String(ahoraS + DURACION_S);
  const firma = createHmac('sha256', llaveDeFirma(clave)).update(vence).digest('base64url');
  return `${vence}.${firma}`;
}

export function sesionValida(valor, clave, ahoraS = Math.floor(Date.now() / 1000)) {
  if (!valor || !clave || typeof valor !== 'string') return false;
  const [vence, firma, ...resto] = valor.split('.');
  if (resto.length || !vence || !firma || !/^\d{1,12}$/.test(vence)) return false;
  if (Number(vence) < ahoraS) return false;
  const esperada = createHmac('sha256', llaveDeFirma(clave)).update(vence).digest();
  let recibida;
  try {
    recibida = Buffer.from(firma, 'base64url');
  } catch {
    return false;
  }
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
}

export function clavesIguales(a, b) {
  const x = createHmac('sha256', 'cmp').update(String(a)).digest();
  const y = createHmac('sha256', 'cmp').update(String(b)).digest();
  return timingSafeEqual(x, y);
}

function leerCookie(req, nombre) {
  const h = req.headers?.cookie;
  if (!h) return null;
  for (const trozo of h.split(';')) {
    const i = trozo.indexOf('=');
    if (i > 0 && trozo.slice(0, i).trim() === nombre) return trozo.slice(i + 1).trim();
  }
  return null;
}

// Solo rutas internas de /docs: nada de //otro-sitio ni de esquemas.
export function destinoSeguro(valor) {
  if (typeof valor !== 'string') return '/docs/index.html';
  if (!/^\/docs(\/[A-Za-z0-9._\-/]*)?$/.test(valor) || valor.includes('..') || valor.includes('//')) return '/docs/index.html';
  return valor;
}

// Ruta pedida -> ruta relativa dentro de docs-privado, o null si no es válida.
export function rutaDeArchivo(r) {
  let ruta = Array.isArray(r) ? r.join('/') : String(r ?? '');
  try {
    ruta = decodeURIComponent(ruta);
  } catch {
    return null;
  }
  ruta = ruta.replace(/^\/+/, '');
  if (ruta === '' || ruta.endsWith('/')) ruta += 'index.html';
  if (ruta.includes('\0') || ruta.includes('\\') || ruta.split('/').some((p) => p === '..' || p === '.' || p === '')) return null;
  if (!Object.hasOwn(TIPOS, path.extname(ruta).toLowerCase())) return null;
  return ruta;
}

function raizDocs() {
  const aqui = path.dirname(fileURLToPath(import.meta.url));
  return [path.join(process.cwd(), 'docs-privado'), path.join(aqui, '..', 'docs-privado')];
}

async function leerArchivo(ruta) {
  for (const raiz of raizDocs()) {
    const completo = path.resolve(raiz, ruta);
    if (!completo.startsWith(path.resolve(raiz) + path.sep)) continue;
    try {
      return await readFile(completo);
    } catch {
      /* siguiente candidata */
    }
  }
  return null;
}

function ipDe(req) {
  const f = req.headers?.['x-forwarded-for'];
  return (typeof f === 'string' ? f.split(',')[0].trim() : '') || req.socket?.remoteAddress || 'desconocida';
}

function bloqueada(ip, ahora = Date.now()) {
  const lista = (fallos.get(ip) ?? []).filter((t) => ahora - t < VENTANA_MS);
  fallos.set(ip, lista);
  return lista.length >= INTENTOS_MAX;
}

function anotarFallo(ip, ahora = Date.now()) {
  const lista = (fallos.get(ip) ?? []).filter((t) => ahora - t < VENTANA_MS);
  lista.push(ahora);
  fallos.set(ip, lista);
  if (fallos.size > 5000) fallos.clear();
}

async function leerCuerpo(req) {
  let total = 0;
  const trozos = [];
  for await (const t of req) {
    total += t.length;
    if (total > MAX_CUERPO) return null;
    trozos.push(t);
  }
  return Buffer.concat(trozos).toString('utf8');
}

function cabecerasBase(res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
}

function pagina(res, estado, html) {
  cabecerasBase(res);
  res.statusCode = estado;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(html);
}

function escapar(t) {
  return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const ESTILO = `
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a1119;color:#e8eef5;
font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px}
.caja{width:100%;max-width:380px;background:#0f1822;border:1px solid #1f2e3d;border-radius:16px;padding:32px;box-shadow:0 20px 60px rgba(0,0,0,.45)}
h1{font-size:22px;margin:0 0 6px;letter-spacing:-.02em}p{margin:0 0 20px;color:#94a6b8;font-size:14px;line-height:1.5}
label{display:block;font-size:13px;color:#94a6b8;margin-bottom:6px}
input{width:100%;padding:12px 14px;border-radius:10px;border:1px solid #2a3b4d;background:#0a1119;color:#e8eef5;font-size:15px}
input:focus{outline:2px solid #ff6259;outline-offset:1px;border-color:#ff6259}
button{margin-top:16px;width:100%;padding:12px;border:0;border-radius:10px;background:#ff6259;color:#fff;font-size:15px;font-weight:600;cursor:pointer}
button:hover{background:#ff7a72}.error{background:#2a1416;border:1px solid #5b2327;color:#ffb4ae;padding:10px 12px;border-radius:10px;font-size:13px;margin-bottom:16px}
.marca{font-weight:700;font-size:15px;margin-bottom:18px;color:#ff6259}`;

export function paginaAcceso({ error = '', siguiente = '/docs/index.html' } = {}) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Documentación · Machea</title><style>${ESTILO}</style></head><body>
<main class="caja"><div class="marca">machea · docs</div><h1>Documentación interna</h1>
<p>Solo para el equipo de Machea. Escribe la clave para entrar.</p>
${error ? `<div class="error" role="alert">${escapar(error)}</div>` : ''}
<form method="post" action="/docs/entrar" autocomplete="off">
<input type="hidden" name="siguiente" value="${escapar(destinoSeguro(siguiente))}">
<label for="clave">Clave</label><input id="clave" name="clave" type="password" required autofocus autocomplete="current-password">
<button type="submit">Entrar</button></form></main></body></html>`;
}

function paginaSinConfigurar() {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Documentación · Machea</title><style>${ESTILO}</style></head><body>
<main class="caja"><div class="marca">machea · docs</div><h1>Acceso no configurado</h1>
<p>La documentación está cerrada hasta que se defina la clave de acceso en el servidor. Avisa a quien administra el despliegue.</p></main></body></html>`;
}

function cookieSesion(valor, maxAge) {
  return `${COOKIE}=${valor}; Path=/docs; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

export default async function handler(req, res) {
  const clave = claveConfigurada();
  if (!clave) return pagina(res, 503, paginaSinConfigurar());

  const url = new URL(req.url, 'https://www.machea.co');
  const r = url.searchParams.get('r') ?? '';
  const metodo = (req.method || 'GET').toUpperCase();

  // Entrar: POST /docs/entrar
  if (r === 'entrar') {
    if (metodo !== 'POST') {
      res.statusCode = 303;
      res.setHeader('Location', '/docs/index.html');
      return res.end();
    }
    const ip = ipDe(req);
    if (bloqueada(ip)) {
      res.setHeader('Retry-After', '600');
      return pagina(res, 429, paginaAcceso({ error: 'Demasiados intentos. Espera unos minutos.' }));
    }
    const cuerpo = await leerCuerpo(req);
    if (cuerpo === null) return pagina(res, 413, paginaAcceso({ error: 'Solicitud demasiado grande.' }));
    const datos = new URLSearchParams(cuerpo);
    const intento = datos.get('clave') ?? '';
    const siguiente = destinoSeguro(datos.get('siguiente'));
    if (clavesIguales(intento, clave)) {
      fallos.delete(ip);
      cabecerasBase(res);
      res.setHeader('Set-Cookie', cookieSesion(crearSesion(clave), DURACION_S));
      res.statusCode = 303;
      res.setHeader('Location', siguiente);
      return res.end();
    }
    anotarFallo(ip);
    await new Promise((ok) => setTimeout(ok, 700));
    return pagina(res, 401, paginaAcceso({ error: 'Clave incorrecta.', siguiente }));
  }

  // Salir: /docs/salir
  if (r === 'salir') {
    cabecerasBase(res);
    res.setHeader('Set-Cookie', cookieSesion('', 0));
    res.statusCode = 303;
    res.setHeader('Location', '/docs/index.html');
    return res.end();
  }

  if (metodo !== 'GET' && metodo !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD, POST');
    return pagina(res, 405, paginaAcceso());
  }

  // Todo lo demás exige sesión: sin ella, nunca se lee un archivo.
  if (!sesionValida(leerCookie(req, COOKIE), clave)) {
    const limpia = r.replace(/^\/+/, '');
    const pedida = limpia && !limpia.endsWith('/') ? `/docs/${limpia}` : '/docs/index.html';
    return pagina(res, 401, paginaAcceso({ siguiente: pedida }));
  }

  // /docs y /docs/ van al índice con su ruta completa, para que los enlaces relativos funcionen.
  if (r === '' || r === '/') {
    cabecerasBase(res);
    res.statusCode = 302;
    res.setHeader('Location', '/docs/index.html');
    return res.end();
  }

  const ruta = rutaDeArchivo(r);
  if (!ruta) return pagina(res, 404, '<!doctype html><meta charset="utf-8"><title>No encontrada</title><p>No encontrada. <a href="/docs/">Volver al inicio</a>');
  const archivo = await leerArchivo(ruta);
  if (!archivo) return pagina(res, 404, '<!doctype html><meta charset="utf-8"><title>No encontrada</title><p>No encontrada. <a href="/docs/">Volver al inicio</a>');

  cabecerasBase(res);
  res.statusCode = 200;
  res.setHeader('Content-Type', TIPOS[path.extname(ruta).toLowerCase()]);
  res.end(metodo === 'HEAD' ? undefined : archivo);
}
