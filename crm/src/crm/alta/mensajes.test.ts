import assert from "node:assert/strict";
import test from "node:test";
import { mensajesDeWhatsApp } from "./mensajes";

test("cada mensaje cumple lo que Meta exige y lleva el nombre de la empresa", () => {
  const lista = mensajesDeWhatsApp("Casa Linda");
  assert.equal(new Set(lista.map((m) => m.nombre)).size, lista.length);
  for (const m of lista) {
    assert.match(m.nombre, /^[a-z0-9_]+$/);
    assert.match(m.cuerpo, /Casa Linda/);
    assert.ok(!/^\s*\{\{|\}\}\s*$/.test(m.cuerpo), `${m.nombre} empieza o termina con una variable`);
    assert.ok(m.cuerpo.length <= 1024 && m.pie.length <= 60);
    for (const v of m.cuerpo.matchAll(/\{\{(\w+)\}\}/g)) assert.ok(["nombre", "proyecto", "resumen", "cita"].includes(v[1]!));
  }
});

test("el nombre de la empresa no puede abrir una variable ni dejar el mensaje sin nombre", () => {
  assert.ok(!mensajesDeWhatsApp("{{resumen}} SAS")[0]!.cuerpo.includes("{{resumen}}"));
  assert.match(mensajesDeWhatsApp("  ")[0]!.cuerpo, /nuestra empresa/);
});
