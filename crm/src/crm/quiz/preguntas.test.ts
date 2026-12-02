import assert from "node:assert/strict";
import test from "node:test";
import { AJUSTES_VACIOS, normalizarAjustes, paraElQuiz, PREGUNTAS_MATCH, PROTEGIDAS, respuestasLegibles } from "./preguntas";

// Las preguntas del formulario de match: qué puede cambiar una empresa y qué no (lo que el modelo necesita).

test("las preguntas que el modelo exige están protegidas", () => {
  assert.deepEqual([...PROTEGIDAS].sort(), ["edad", "habitaciones", "ingresos", "personas", "tipo", "zona"]);
  assert.ok(PREGUNTAS_MATCH.some((p) => p.id === "entorno_deseado" && !p.protegida));
});

test("se pueden cambiar el título, la ayuda y las etiquetas, nunca los valores", () => {
  const r = normalizarAjustes({
    ajustes: { ingresos: { titulo: "  ¿Cuánto ganan en tu casa?  ", ayuda: "Suma todo", etiquetas: { "≤2 SMMLV": "Hasta $3,5 millones" } } },
    ocultas: [],
    extras: [],
  });
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.valor.ajustes.ingresos?.titulo, "¿Cuánto ganan en tu casa?");
  assert.equal(r.valor.ajustes.ingresos?.etiquetas?.["≤2 SMMLV"], "Hasta $3,5 millones");
  const malo = normalizarAjustes({ ajustes: { ingresos: { etiquetas: { "inventado": "x" } } }, ocultas: [], extras: [] });
  assert.equal(malo.ok, false, "una opción que no existe no se acepta");
});

test("una pregunta protegida no se oculta ni se recorta; el entorno sí se recorta, sin quedar vacío", () => {
  assert.equal(normalizarAjustes({ ajustes: {}, ocultas: ["ingresos"], extras: [] }).ok, false);
  assert.equal(normalizarAjustes({ ajustes: { tipo: { quitar: ["VIS"] } }, ocultas: [], extras: [] }).ok, false);
  const ok = normalizarAjustes({ ajustes: { entorno_deseado: { quitar: ["sauna", "voleibol playa"] } }, ocultas: [], extras: [] });
  assert.ok(ok.ok);
  const todas = PREGUNTAS_MATCH.find((p) => p.id === "entorno_deseado")!.opciones.map((o) => o.v);
  assert.equal(normalizarAjustes({ ajustes: { entorno_deseado: { quitar: todas } }, ocultas: [], extras: [] }).ok, false);
  assert.ok(normalizarAjustes({ ajustes: {}, ocultas: ["entorno_deseado"], extras: [] }).ok, "la opcional sí se oculta");
});

test("se pueden agregar preguntas extra, con tope", () => {
  const extra = (n: number) => ({ id: `extra_${n}`, titulo: `Pregunta ${n}`, ayuda: "", opciones: ["Sí", "No"] });
  const r = normalizarAjustes({ ajustes: {}, ocultas: [], extras: [extra(1)] });
  assert.ok(r.ok);
  assert.deepEqual(r.valor.extras[0]!.opciones, ["Sí", "No"]);
  assert.equal(normalizarAjustes({ ajustes: {}, ocultas: [], extras: [1, 2, 3, 4, 5, 6].map(extra) }).ok, false, "máximo 5");
  assert.equal(normalizarAjustes({ ajustes: {}, ocultas: [], extras: [{ ...extra(1), opciones: ["Solo una"] }] }).ok, false, "mínimo 2 opciones");
  assert.equal(normalizarAjustes({ ajustes: {}, ocultas: [], extras: [{ ...extra(1), id: "edad" }] }).ok, false, "no pisa una pregunta del modelo");
  assert.equal(normalizarAjustes({ ajustes: {}, ocultas: [], extras: [extra(1), extra(1)] }).ok, false, "ids repetidos");
});

test("lo que recibe el quiz usa sus propios nombres de campo", () => {
  const r = normalizarAjustes({
    ajustes: { tipo: { titulo: "¿VIS o No VIS?" }, entorno_deseado: { quitar: ["sauna"] } },
    ocultas: [],
    extras: [{ id: "extra_1", titulo: "¿Tienes crédito aprobado?", ayuda: "", opciones: ["Sí", "No"] }],
  });
  assert.ok(r.ok);
  const q = paraElQuiz(r.valor);
  assert.equal(q.ajustes.tipo?.title, "¿VIS o No VIS?");
  assert.deepEqual(q.ajustes.entorno_deseado?.quitar, ["sauna"]);
  assert.deepEqual(q.extras[0], { id: "extra_1", title: "¿Tienes crédito aprobado?", sub: "", options: [{ v: "Sí", label: "Sí" }, { v: "No", label: "No" }] });
  assert.deepEqual(paraElQuiz(AJUSTES_VACIOS), { ajustes: {}, ocultas: [], extras: [] });
});

test("las respuestas se guardan legibles, con los textos de la empresa, y se ignora lo que no es una pregunta", () => {
  const r = normalizarAjustes({
    ajustes: { ingresos: { titulo: "Ingresos del hogar", etiquetas: { "2–4 SMMLV": "De $3,5 a $7 millones" } } },
    ocultas: [],
    extras: [{ id: "extra_1", titulo: "¿Crédito aprobado?", ayuda: "", opciones: ["Sí", "No"] }],
  });
  assert.ok(r.ok);
  const legibles = respuestasLegibles(
    { ingresos: "2–4 SMMLV", entorno_deseado: ["piscina", "gymnasio"], edad: 31, extra_1: "Sí", extra_2: "no existe", __proto__x: "malo", zona: "Suba" },
    r.valor,
  );
  assert.deepEqual(legibles, [
    { clave: "zona", etiqueta: "¿Dónde te gustaría vivir?", valor: "Suba" },
    { clave: "ingresos", etiqueta: "Ingresos del hogar", valor: "De $3,5 a $7 millones" },
    { clave: "entorno_deseado", etiqueta: "¿Buscas algo en particular del entorno?", valor: "Piscina, Gimnasio" },
    { clave: "edad", etiqueta: "¿Cuántos años tienes?", valor: "31" },
    { clave: "extra_1", etiqueta: "¿Crédito aprobado?", valor: "Sí" },
  ]);
  assert.deepEqual(respuestasLegibles({ extra_1: "Tal vez" }, r.valor), [], "una opción que no existe en la extra no se guarda");
});
