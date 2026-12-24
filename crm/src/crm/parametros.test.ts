import assert from "node:assert/strict";
import test from "node:test";
import { obtenerObjeto } from "./objetos";
import { leerEstadoLista, numeroDePagina } from "./parametros";
import { esPerfil } from "./perfiles";
import { valorComparable } from "./servidor/repositorio";

test("dirección: una página imposible no llega a la base de datos", () => {
  for (const [v, n] of [["3", 3], ["2.9", 2], ["-4", 1], ["abc", 1], ["Infinity", 1], ["99999999999999999999", 100_000], [undefined, 1]] as const) assert.equal(numeroDePagina(v), n, String(v));
});

test("dirección: «constructor» y «__proto__» no son objetos ni perfiles", () => {
  for (const x of ["constructor", "__proto__", "toString", "noexiste"]) {
    assert.equal(obtenerObjeto(x), undefined, x);
    assert.equal(esPerfil(x), false, x);
  }
  assert.ok(obtenerObjeto("candidatos"));
});

test("dirección: el valor de un filtro siempre es un texto corto", () => {
  const def = obtenerObjeto("candidatos")!;
  const f = [{ campo: "ciudad", operador: "contiene", valor: 5 }, { campo: "ciudad", operador: "igual", valor: { a: 1 } }, { campo: "ciudad", operador: "igual", valor: "x".repeat(900) }];
  const { filtros } = leerEstadoLista(def, { f: JSON.stringify(f) });
  assert.equal(filtros[0]!.valor, "5");
  assert.equal(filtros[1]!.valor, undefined);
  assert.equal(String(filtros[2]!.valor).length, 200);
  assert.deepEqual(leerEstadoLista(def, { f: "{no es json" }).filtros, []);
});

test("filtros: solo se compara lo que PostgreSQL entiende", () => {
  assert.ok(valorComparable("PgTimestamp", "2026-12-24"));
  for (const v of ["hoy", "2026-02-31", "", "24/12/2026"]) assert.equal(valorComparable("PgTimestamp", v), false, v);
  assert.ok(valorComparable("PgInteger", "12"));
  for (const v of ["abc", "1.5", "99999999999"]) assert.equal(valorComparable("PgInteger", v), false, v);
  assert.equal(valorComparable("PgUUID", "-".repeat(36)), false);
  assert.ok(valorComparable("PgText", "lo que sea"));
});
