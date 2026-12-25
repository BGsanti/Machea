import assert from "node:assert/strict";
import test from "node:test";
import { colaDe, esPlazo, estadoTras, etiquetaMotivo, haceCuanto, MOTIVOS, MOTIVOS_EMPRESA, sugerirDecision, textoSugerencia } from "./calificacion";

test("cada decisión deja el lead en el estado que dice", () => {
  assert.equal(estadoTras("si", "nuevo"), "calificado");
  assert.equal(estadoTras("no", "calificado"), "no_calificado");
  assert.equal(estadoTras("seguimiento", "no_calificado"), "en_seguimiento");
  assert.equal(estadoTras("no_contesto", "nuevo"), "contactado");
  assert.equal(estadoTras("no_contesto", "en_seguimiento"), "en_seguimiento", "no contestar una vez no lo devuelve atrás");
});

test("la sugerencia da razones y calla cuando no hay señales claras", () => {
  assert.deepEqual(sugerirDecision({ valoracion: "caliente", cita: true }), { hacia: "si", razones: ["está caliente", "ya tiene cita"] });
  assert.equal(textoSugerencia(sugerirDecision({ valoracion: "frio", cita: false })!), "Parece que no: está frío");
  assert.equal(sugerirDecision({ valoracion: "tibio", cita: false }), null);
  assert.equal(sugerirDecision({ valoracion: null, cita: false, intentosSinRespuesta: 3 }), null);
  assert.equal(sugerirDecision({ valoracion: null, cita: false, intentosSinRespuesta: 4 })?.hacia, "no");
  assert.equal(sugerirDecision({ valoracion: "frio", cita: true })?.hacia, "si", "con cita ya no se sugiere descartarlo");
});

test("los motivos son los mismos para compradores y empresas, con otras palabras", () => {
  assert.deepEqual(MOTIVOS.map((m) => m.valor), MOTIVOS_EMPRESA.map((m) => m.valor));
  assert.equal(etiquetaMotivo("presupuesto"), "No le alcanza");
  assert.equal(etiquetaMotivo("inventado"), null);
});

test("cola y plazo desconocidos no pasan", () => {
  assert.equal(colaDe("calientes"), "calientes");
  assert.equal(colaDe("'; drop"), "todos");
  assert.equal(esPlazo(7), true);
  assert.equal(esPlazo(9999), false);
});

test("hace cuánto", () => {
  const ahora = "2026-12-25T15:00:00Z";
  assert.equal(haceCuanto("2026-12-25T14:59:40Z", ahora), "ahora");
  assert.equal(haceCuanto("2026-12-25T14:55:00Z", ahora), "hace 5 min");
  assert.equal(haceCuanto("2026-12-25T12:00:00Z", ahora), "hace 3 h");
  assert.equal(haceCuanto("2026-12-24T10:00:00Z", ahora), "hace 1 día");
  assert.equal(haceCuanto("2026-11-20T10:00:00Z", ahora), "hace 1 mes");
  assert.equal(haceCuanto("2026-09-20T10:00:00Z", ahora), "hace 3 meses");
  assert.equal(haceCuanto("no es fecha", ahora), "");
});
