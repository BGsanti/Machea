import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { AlmacenDisco, AlmacenSupabase, almacenDeArchivos, llaveValida } from "./almacen";

const carpeta = mkdtempSync(path.join(tmpdir(), "crm-archivos-"));
after(() => rmSync(carpeta, { recursive: true, force: true }));

test("solo se aceptan llaves simples, sin salir de la carpeta", () => {
  assert.ok(llaveValida("11111111-1111-4111-8111-111111111111/proyectos/abc/def.webp"));
  for (const mala of ["../etc/passwd", "a/../../b", "/raiz", "a\\b", "", "a//b", "con espacio.webp", "A".repeat(300)]) {
    assert.ok(!llaveValida(mala), mala);
  }
});

test("en disco: guarda, lee y borra", async () => {
  const a = new AlmacenDisco(carpeta);
  const datos = new Uint8Array([1, 2, 3]);
  await a.guardar("empresa/proyectos/p1/f1.webp", datos, "image/webp");
  assert.deepEqual(await a.leer("empresa/proyectos/p1/f1.webp"), datos);
  await a.borrar("empresa/proyectos/p1/f1.webp");
  assert.equal(await a.leer("empresa/proyectos/p1/f1.webp"), null);
  assert.ok(!existsSync(path.join(carpeta, "..", "f1.webp")));
});

test("en disco: una llave mala se rechaza antes de tocar nada", async () => {
  const a = new AlmacenDisco(carpeta);
  await assert.rejects(a.guardar("../fuera.webp", new Uint8Array([1]), "image/webp"));
  assert.equal(await a.leer("../fuera.webp"), null);
});

test("Supabase: arma las peticiones de Storage con la llave de servicio", async () => {
  const pedidas: { url: string; metodo: string; cabeceras: Record<string, string> }[] = [];
  const fetchFalso = (async (url: string, init?: RequestInit) => {
    pedidas.push({ url, metodo: init?.method ?? "GET", cabeceras: Object.fromEntries(new Headers(init?.headers).entries()) });
    if ((init?.method ?? "GET") === "GET") return new Response(new Uint8Array([9]), { status: 200 });
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  const a = new AlmacenSupabase("https://x.supabase.co/", "llave-secreta", "crm-archivos", fetchFalso);
  await a.guardar("e/f.webp", new Uint8Array([1]), "image/webp");
  assert.deepEqual(await a.leer("e/f.webp"), new Uint8Array([9]));
  await a.borrar("e/f.webp");
  assert.equal(pedidas[0]!.url, "https://x.supabase.co/storage/v1/object/crm-archivos/e/f.webp");
  assert.equal(pedidas[0]!.metodo, "POST");
  assert.equal(pedidas[0]!.cabeceras.authorization, "Bearer llave-secreta");
  assert.equal(pedidas[0]!.cabeceras["x-upsert"], "true");
  assert.equal(pedidas[2]!.metodo, "DELETE");
});

test("Supabase: un 404 al leer es «no existe», no un error", async () => {
  const a = new AlmacenSupabase("https://x.supabase.co", "k", "b", (async () => new Response("no", { status: 404 })) as unknown as typeof fetch);
  assert.equal(await a.leer("e/f.webp"), null);
});

test("sin Supabase, en desarrollo se usa el disco; en producción se exige Supabase", () => {
  assert.ok(almacenDeArchivos({ NODE_ENV: "development", CRM_ARCHIVOS_DIR: carpeta }) instanceof AlmacenDisco);
  assert.ok(almacenDeArchivos({ NODE_ENV: "production", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_KEY: "k" }) instanceof AlmacenSupabase);
  assert.throws(() => almacenDeArchivos({ NODE_ENV: "production" }), /SUPABASE/);
});
