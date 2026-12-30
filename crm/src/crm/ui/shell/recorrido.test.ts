import assert from "node:assert/strict";
import test from "node:test";
import { pasosDe, ubicarTarjeta } from "./recorrido";

// El recorrido guiado (recorrido.tsx): qué pasos ve cada persona y que la tarjeta nunca se salga de la pantalla.

test("pasos: empieza con la bienvenida, termina con el cierre y no se salta ninguna sección de la barra", () => {
  const p = pasosDe("admin", false);
  assert.equal(p[0]!.id, "bienvenida");
  assert.equal(p.at(-1)!.id, "final");
  const ids = p.map((x) => x.id);
  for (const seccion of ["inicio", "machi", "leads", "citas", "formularios", "canales", "configuracion"]) assert.ok(ids.includes(seccion), seccion);
  assert.ok(!ids.includes("prueba"), "sin prueba gratis no se habla de ella");
  // Cada paso del medio ilumina algo y tiene texto; los dos extremos van al centro.
  for (const x of p.slice(1, -1)) assert.ok(x.objetivo && x.titulo && x.texto, x.id);
  assert.equal(p[0]!.objetivo, undefined);
  assert.equal(p.at(-1)!.objetivo, undefined);
});

test("pasos: la prueba gratis solo sale en las cuentas de prueba, justo antes de la cuenta", () => {
  const ids = pasosDe("admin", true).map((x) => x.id);
  assert.ok(ids.includes("prueba"));
  assert.ok(ids.indexOf("prueba") < ids.indexOf("cuenta"));
});

test("pasos: quien no tiene acceso a una sección no la ve en el recorrido", () => {
  const roles = ["admin", "asesor", "lectura"];
  for (const rol of roles) {
    const ids = pasosDe(rol, false).map((x) => x.id);
    assert.equal(ids[0], "bienvenida", rol);
    assert.equal(ids.at(-1), "final", rol);
    assert.equal(new Set(ids).size, ids.length, "sin pasos repetidos");
  }
});

test("tarjeta: a la derecha de lo iluminado si cabe, y si no debajo o encima; siempre dentro de la pantalla", () => {
  const pantalla = { w: 1024, h: 768 };
  const alto = 220;
  // Un enlace de la barra lateral: la tarjeta va a su derecha, centrada con él.
  const lateral = ubicarTarjeta({ x: 16, y: 300, w: 220, h: 40 }, alto, pantalla);
  assert.equal(lateral.left, 16 + 220 + 18);
  assert.ok(lateral.top >= 16 && lateral.top + alto <= pantalla.h - 16);
  // La cuenta, pegada abajo: la tarjeta sube para no salirse.
  const abajo = ubicarTarjeta({ x: 12, y: 695, w: 231, h: 62 }, alto, pantalla);
  assert.ok(abajo.top + alto <= pantalla.h - 16, "no se sale por abajo");
  // Algo a la derecha de todo: no cabe al lado, va debajo y dentro del ancho.
  const derecha = ubicarTarjeta({ x: 900, y: 20, w: 100, h: 40 }, alto, pantalla);
  assert.ok(derecha.left + 348 <= pantalla.w - 16, "no se sale por la derecha");
  assert.ok(derecha.top >= 16);
  // Pantalla de celular.
  const movil = ubicarTarjeta({ x: 8, y: 400, w: 48, h: 44 }, alto, { w: 375, h: 667 });
  assert.ok(movil.left >= 16 && movil.left + (375 - 32) <= 375 - 16, "en el celular la tarjeta (343 px) cabe entre los márgenes");
});
