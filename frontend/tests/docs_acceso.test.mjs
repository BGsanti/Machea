// Pruebas del acceso a /docs (api/docs.js): `node --test tests/docs_acceso.test.mjs` desde frontend/.
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { describe, it, beforeEach } from 'node:test';

import handler, { clavesIguales, crearSesion, destinoSeguro, paginaAcceso, rutaDeArchivo, sesionValida } from '../api/docs.js';

const CLAVE = 'una-clave-larga-2026';

function pedir({ metodo = 'GET', r = '', cuerpo = '', cookie = '' } = {}) {
  const req = Readable.from(cuerpo ? [Buffer.from(cuerpo)] : []);
  req.method = metodo;
  req.url = `/api/docs?r=${encodeURIComponent(r)}`;
  req.headers = { cookie, 'x-forwarded-for': '9.9.9.9' };
  const salida = { estado: 0, cab: {}, cuerpo: Buffer.alloc(0) };
  const res = {
    statusCode: 200,
    setHeader: (k, v) => { salida.cab[k.toLowerCase()] = v; },
    end: (c) => { salida.estado = res.statusCode; salida.cuerpo = c ? Buffer.from(c) : Buffer.alloc(0); },
  };
  return handler(req, res).then(() => salida);
}

describe('acceso a /docs', () => {
  beforeEach(() => { process.env.DOCS_CLAVE = CLAVE; });

  it('sin clave configurada no sirve nada', async () => {
    delete process.env.DOCS_CLAVE;
    const s = await pedir({ r: 'index.html' });
    assert.equal(s.estado, 503);
    assert.ok(!s.cuerpo.toString().includes('Machea es la plataforma'));
  });

  it('una clave corta cuenta como no configurada', async () => {
    process.env.DOCS_CLAVE = 'corta';
    assert.equal((await pedir({ r: 'index.html' })).estado, 503);
  });

  it('sin sesión muestra el acceso y nunca el contenido', async () => {
    for (const r of ['index.html', 'whatsapp/webhooks.html', 'assets/docs.css', 'assets/search-index.js']) {
      const s = await pedir({ r });
      assert.equal(s.estado, 401, r);
      assert.match(s.cuerpo.toString(), /Escribe la clave/);
      assert.match(s.cab['cache-control'], /no-store/);
      assert.match(s.cab['x-robots-tag'], /noindex/);
    }
  });

  it('una cookie falsa o vencida no sirve', async () => {
    assert.equal((await pedir({ r: 'index.html', cookie: 'machea_docs=123.abc' })).estado, 401);
    const vencida = crearSesion(CLAVE, Math.floor(Date.now() / 1000) - 8 * 24 * 3600);
    assert.equal((await pedir({ r: 'index.html', cookie: `machea_docs=${vencida}` })).estado, 401);
    const otra = crearSesion('otra-clave-distinta-1');
    assert.equal((await pedir({ r: 'index.html', cookie: `machea_docs=${otra}` })).estado, 401);
  });

  it('clave incorrecta: 401 y sin cookie', async () => {
    const s = await pedir({ metodo: 'POST', r: 'entrar', cuerpo: 'clave=mala&siguiente=/docs/' });
    assert.equal(s.estado, 401);
    assert.equal(s.cab['set-cookie'], undefined);
    assert.match(s.cuerpo.toString(), /Clave incorrecta/);
  });

  it('clave correcta: cookie HttpOnly/Secure y redirección', async () => {
    const s = await pedir({ metodo: 'POST', r: 'entrar', cuerpo: `clave=${CLAVE}&siguiente=/docs/arquitectura.html` });
    assert.equal(s.estado, 303);
    assert.equal(s.cab.location, '/docs/arquitectura.html');
    assert.match(s.cab['set-cookie'], /HttpOnly/);
    assert.match(s.cab['set-cookie'], /Secure/);
    assert.match(s.cab['set-cookie'], /Path=\/docs/);
  });

  it('con sesión sirve las páginas y recursos con su tipo', async () => {
    const cookie = `machea_docs=${crearSesion(CLAVE)}`;
    const html = await pedir({ r: 'index.html', cookie });
    assert.equal(html.estado, 200);
    assert.match(html.cab['content-type'], /text\/html/);
    assert.match(html.cuerpo.toString(), /Documentación de Machea/);
    const css = await pedir({ r: 'assets/docs.css', cookie });
    assert.equal(css.estado, 200);
    assert.match(css.cab['content-type'], /text\/css/);
    const fuente = await pedir({ r: 'assets/fonts/inter-latin.woff2', cookie });
    assert.equal(fuente.estado, 200);
    assert.match(fuente.cab['content-type'], /font\/woff2/);
  });

  it('/docs con sesión va al índice; lo inexistente da 404', async () => {
    const cookie = `machea_docs=${crearSesion(CLAVE)}`;
    const raiz = await pedir({ r: '', cookie });
    assert.equal(raiz.estado, 302);
    assert.equal(raiz.cab.location, '/docs/index.html');
    assert.equal((await pedir({ r: 'no-existe.html', cookie })).estado, 404);
  });

  it('no se escapa de la carpeta ni se leen archivos que no son del sitio', async () => {
    const cookie = `machea_docs=${crearSesion(CLAVE)}`;
    for (const r of ['../vercel.json', '..%2Fvercel.json', 'assets/../../package.json', '..\\x', '%00.html', 'build.py', 'content/index.md']) {
      const s = await pedir({ r, cookie });
      assert.notEqual(s.estado, 200, r);
    }
  });

  it('salir borra la cookie', async () => {
    const s = await pedir({ r: 'salir' });
    assert.equal(s.estado, 303);
    assert.match(s.cab['set-cookie'], /Max-Age=0/);
  });

  it('tras 8 claves malas seguidas se bloquea', async () => {
    process.env.DOCS_CLAVE = CLAVE;
    let ultimo;
    for (let i = 0; i < 9; i++) ultimo = await pedir({ metodo: 'POST', r: 'entrar', cuerpo: 'clave=x' });
    assert.equal(ultimo.estado, 429);
  });
});

describe('utilidades', () => {
  it('sesionValida rechaza basura', () => {
    for (const v of ['', 'a', 'a.b.c', '1.', '.x', null, undefined, '99999999999999.x']) assert.equal(sesionValida(v, CLAVE), false);
  });
  it('destinoSeguro solo admite rutas de /docs', () => {
    assert.equal(destinoSeguro('https://malo.com'), '/docs/index.html');
    assert.equal(destinoSeguro('//malo.com'), '/docs/index.html');
    assert.equal(destinoSeguro('/docs/../x'), '/docs/index.html');
    assert.equal(destinoSeguro('/docs/whatsapp/webhooks.html'), '/docs/whatsapp/webhooks.html');
  });
  it('rutaDeArchivo', () => {
    assert.equal(rutaDeArchivo(''), 'index.html');
    assert.equal(rutaDeArchivo('whatsapp/'), 'whatsapp/index.html');
    assert.equal(rutaDeArchivo('a/../b.html'), null);
    assert.equal(rutaDeArchivo('x.exe'), null);
  });
  it('clavesIguales compara sin importar el largo', () => {
    assert.ok(clavesIguales('abc', 'abc'));
    assert.ok(!clavesIguales('abc', 'abcd'));
  });
  it('la página de acceso escapa el destino', () => {
    assert.ok(!paginaAcceso({ siguiente: '"><script>' }).includes('<script>'));
  });
});
