import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { SCRIPT_TEMA } from "./tema";

/** Corre el script de <head> como lo correría el navegador y devuelve el tema que deja puesto. */
function temaAlAbrir(pathname: string, guardado: string | null): string | undefined {
  let puesto: string | undefined;
  vm.runInNewContext(SCRIPT_TEMA, {
    location: { pathname },
    localStorage: { getItem: () => guardado },
    matchMedia: () => ({ matches: true }),
    document: { documentElement: { setAttribute: (_: string, v: string) => (puesto = v) } },
  });
  return puesto;
}

test("las páginas de marca de una empresa salen en claro, haya elegido lo que haya elegido quien las mira", () => {
  for (const ruta of ["/p/torre-norte", "/c/acme", "/f/contacto", "/crm/p/torre-norte"]) {
    for (const guardado of [null, "oscuro", "sistema"]) assert.equal(temaAlAbrir(ruta, guardado), "claro", `${ruta} ${guardado}`);
  }
});

test("el CRM sigue en oscuro por defecto y respeta lo elegido", () => {
  assert.equal(temaAlAbrir("/formularios", null), "oscuro");
  assert.equal(temaAlAbrir("/crm/configuracion", "claro"), "claro");
  assert.equal(temaAlAbrir("/canales", "sistema"), "oscuro");
  assert.equal(temaAlAbrir("/login", null), "claro");
  assert.equal(temaAlAbrir("/login", "oscuro"), "oscuro");
});
