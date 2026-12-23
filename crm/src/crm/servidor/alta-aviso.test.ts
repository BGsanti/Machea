import assert from "node:assert/strict";
import test from "node:test";
import { avisarAlEquipo, textoAviso, urlAviso } from "./alta-aviso";

function conUrl<T>(valor: string | undefined, fn: () => Promise<T>): Promise<T> {
  const antes = process.env.ALTA_AVISO_URL;
  if (valor === undefined) delete process.env.ALTA_AVISO_URL;
  else process.env.ALTA_AVISO_URL = valor;
  return fn().finally(() => {
    if (antes === undefined) delete process.env.ALTA_AVISO_URL;
    else process.env.ALTA_AVISO_URL = antes;
  });
}

test("sin URL, o con una que no es https, no llama a nadie", async () => {
  let llamadas = 0;
  const falso = (async () => { llamadas++; return new Response("ok"); }) as typeof fetch;
  await conUrl(undefined, async () => assert.equal(await avisarAlEquipo("hola", falso), false));
  await conUrl("http://inseguro.example/hook", async () => assert.equal(await avisarAlEquipo("hola", falso), false));
  assert.equal(urlAviso(), null);
  assert.equal(llamadas, 0);
});

test("manda el texto como JSON y devuelve true si el servicio responde bien", async () => {
  let visto: { url: string; init: RequestInit } | null = null;
  const falso = (async (url: string, init: RequestInit) => { visto = { url, init }; return new Response("ok", { status: 200 }); }) as unknown as typeof fetch;
  await conUrl("https://hooks.example/abc", async () => assert.equal(await avisarAlEquipo("Casa Linda envió su número", falso), true));
  const v = visto as unknown as { url: string; init: RequestInit };
  assert.equal(v.url, "https://hooks.example/abc");
  assert.equal(v.init.method, "POST");
  assert.deepEqual(JSON.parse(String(v.init.body)), { text: "Casa Linda envió su número" });
});

test("un error de red o una respuesta mala no lanzan", async () => {
  const cae = (async () => { throw new Error("sin red"); }) as typeof fetch;
  const mala = (async () => new Response("no", { status: 500 })) as typeof fetch;
  await conUrl("https://hooks.example/abc", async () => {
    assert.equal(await avisarAlEquipo("x", cae), false);
    assert.equal(await avisarAlEquipo("x", mala), false);
  });
});

test("el texto es una sola línea, nombra la empresa y recorta lo muy largo", async () => {
  assert.equal(textoAviso("Casa\nLinda", "Tu número", "+573001234567"), "Alta en el CRM: Casa Linda avisó «Tu número» · +573001234567. Revísalo en su Puesta en marcha.");
  assert.match(textoAviso("", "WhatsApp"), /una empresa avisó «WhatsApp»\./);
  let cuerpo = "";
  const falso = (async (_u: string, init: RequestInit) => { cuerpo = String(init.body); return new Response("ok"); }) as unknown as typeof fetch;
  await conUrl("https://hooks.example/abc", () => avisarAlEquipo("a".repeat(900), falso));
  assert.equal(JSON.parse(cuerpo).text.length, 500);
});
