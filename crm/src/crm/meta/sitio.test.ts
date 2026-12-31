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
