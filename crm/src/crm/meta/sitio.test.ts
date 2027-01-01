import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { codigoDelSitio } from "./sitio";

function portada(ok = true) {
  const enviados: { url: string; body: string }[] = [];
  const leads: unknown[][] = [];
  const V = { sitio: "", leer: () => ({ utm_source: "facebook", acepta_pixel: "si" }), id: () => "ev-1", pixel: () => {}, lead: (...a: unknown[]) => leads.push(a) };
  const window = {
    MacheaVisita: V,
    navigator: { userAgent: "Mozilla/5.0 (prueba)" },
    fetch: (url: string, o: { body: string }) => {
      enviados.push({ url, body: o.body });
      return Promise.resolve({ ok });
    },
  };
  runInNewContext(codigoDelSitio("1234567890123456"), { window });
  return { window, enviados, leads };
}

test("la solicitud de demo sale con la atribución y avisa el Lead con el mismo id", async () => {
  const p = portada();
  await p.window.fetch("https://x.supabase.co/rest/v1/rpc/solicitar_demo", { body: JSON.stringify({ p_nombre: "Ana", p_origen: { pagina: "/" } }) });
  const cuerpo = JSON.parse(p.enviados[0]!.body);
  assert.equal(cuerpo.p_nombre, "Ana");
  assert.equal(cuerpo.p_origen.pagina, "/");
  assert.deepEqual(cuerpo.p_origen.atribucion, { utm_source: "facebook", acepta_pixel: "si", event_id: "ev-1", agente: "Mozilla/5.0 (prueba)" });
  assert.deepEqual(p.leads, [["1234567890123456", "ev-1"]]);
});

test("la inscripción al webinar avisa el Lead; lo demás no se toca y un error no cuenta", async () => {
  const p = portada();
  await p.window.fetch("https://api.example/api/webinar/inscripcion", { body: '{"a":1}' });
  await p.window.fetch("https://api.example/api/health", { body: '{"a":2}' });
  assert.deepEqual(p.enviados.map((e) => e.body), ['{"a":1}', '{"a":2}']);
  assert.equal(p.leads.length, 1);
  const mal = portada(false);
  await mal.window.fetch("https://x.supabase.co/rest/v1/rpc/solicitar_demo", { body: "{}" });
  assert.equal(mal.leads.length, 0);
});

// El registro (/acceso) tiene contraseñas: ahí no puede entrar el script de Meta; el aviso es una imagen.
function registro(pixel: string | null, consentimiento: string | null, pathname = "/acceso/") {
  const imagenes: string[] = [];
  const pixeles: unknown[][] = [];
  const V = { sitio: "", leer: () => ({ fbp: "fb.1.2.3", fbc: "fb.1.4.abc" }), id: () => "ev-9", pixel: (...a: unknown[]) => pixeles.push(a), lead: () => {} };
  const window = {
    MacheaVisita: V,
    MacheaSitio: undefined as undefined | { cuentaCreada(): void },
    location: { pathname },
    localStorage: { getItem: (k: string) => (k === `machea_meta_${pixel}` ? consentimiento : null) },
    Image: class {
      set src(u: string) {
        imagenes.push(u);
      }
    },
    navigator: { userAgent: "Mozilla/5.0 (prueba)" },
    fetch: () => Promise.resolve({ ok: true }),
  };
  runInNewContext(codigoDelSitio(pixel), { window });
  return { window, imagenes, pixeles };
}

test("en el registro no se carga el píxel y la cuenta nueva avisa CompleteRegistration con una imagen", () => {
  const p = registro("1234567890123456", "si");
  p.window.MacheaSitio!.cuentaCreada();
  assert.deepEqual(p.pixeles, [], "V.pixel cargaría el script de Meta en la página de la contraseña");
  assert.equal(p.imagenes.length, 1);
  const u = new URL(p.imagenes[0]!);
  assert.equal(u.origin + u.pathname, "https://www.facebook.com/tr");
  assert.deepEqual(Object.fromEntries(u.searchParams), { id: "1234567890123456", ev: "CompleteRegistration", noscript: "1", eid: "ev-9", fbp: "fb.1.2.3", fbc: "fb.1.4.abc" });
});

test("sin «Aceptar», o sin píxel conectado, crear la cuenta no le avisa nada a Meta", () => {
  for (const [pixel, consentimiento] of [["1234567890123456", null], ["1234567890123456", "no"], [null, "si"]] as const) {
    const p = registro(pixel, consentimiento);
    p.window.MacheaSitio?.cuentaCreada();
    assert.deepEqual(p.imagenes, []);
  }
});

test("fuera del registro el píxel se sigue cargando como antes", () => {
  assert.equal(registro("1234567890123456", "si", "/").pixeles.length, 1);
});
