import assert from "node:assert/strict";
import test from "node:test";
import { pedirAgentes } from "./agentes";

const CUENTA = "11111111-2222-3333-4444-555555555555";

function conSecreto<T>(valor: string | undefined, fn: () => Promise<T>): Promise<T> {
  const antes = process.env.AGENTES_CRM_SECRET;
  if (valor === undefined) delete process.env.AGENTES_CRM_SECRET;
  else process.env.AGENTES_CRM_SECRET = valor;
  return fn().finally(() => {
    if (antes === undefined) delete process.env.AGENTES_CRM_SECRET;
    else process.env.AGENTES_CRM_SECRET = antes;
  });
}

test("sin secreto no llama al backend", async () => {
  let llamadas = 0;
  const falso = (async () => { llamadas++; return new Response("{}", { status: 202 }); }) as typeof fetch;
  await conSecreto(undefined, async () => assert.equal(await pedirAgentes({ cuentaId: CUENTA, nombre: "Casa Linda" }, falso), false));
  await conSecreto("corto", async () => assert.equal(await pedirAgentes({ cuentaId: CUENTA, nombre: "Casa Linda" }, falso), false));
  assert.equal(llamadas, 0);
});

test("manda el secreto en la cabecera y la empresa en el cuerpo", async () => {
  let visto: { url: string; init: RequestInit } | null = null;
  const falso = (async (url: string, init: RequestInit) => { visto = { url, init }; return new Response("{}", { status: 202 }); }) as unknown as typeof fetch;
  const secreto = "s".repeat(30);
  await conSecreto(secreto, async () => {
    assert.equal(await pedirAgentes({ cuentaId: CUENTA, nombre: "Casa Linda", sitio: "https://casalinda.co", ciudad: "Cali" }, falso), true);
  });
  assert.ok(visto);
  const v = visto as unknown as { url: string; init: RequestInit };
  assert.match(v.url, /\/api\/agentes\/aprovisionar$/);
  assert.equal((v.init.headers as Record<string, string>)["x-machea-secreto"], secreto);
  assert.deepEqual(JSON.parse(String(v.init.body)), { cuentaId: CUENTA, nombre: "Casa Linda", sitio: "https://casalinda.co", ciudad: "Cali" });
});

test("un error del backend o de red no lanza", async () => {
  const secreto = "s".repeat(30);
  await conSecreto(secreto, async () => {
    assert.equal(await pedirAgentes({ cuentaId: CUENTA, nombre: "X" }, (async () => new Response("{}", { status: 503 })) as typeof fetch), false);
    assert.equal(await pedirAgentes({ cuentaId: CUENTA, nombre: "X" }, (async () => { throw new Error("red"); }) as typeof fetch), false);
  });
});
