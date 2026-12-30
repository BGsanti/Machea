import assert from "node:assert/strict";
import test from "node:test";
import { obtenerObjeto } from "./objetos";
import { leerEstadoLista } from "./parametros";
import { diaEnPalabras, diasCercanos, enlaceGoogleCalendar, horaCorta, mensajeDeConfirmacion, partirNombre, pasoEnPalabras, seCruza } from "./seguimiento";

// Miércoles 30 de diciembre de 2026, 10:00 a. m. en Bogotá.
const ahora = new Date("2026-12-30T15:00:00Z");
const cita = (inicio: string) => ({ id: "c", asunto: "Demo", inicio, minutos: 25 });
const tarea = (vence: string | null) => ({ id: "t", asunto: "Volver a llamar", vence });

test("lo que sigue: gana lo más urgente", () => {
  const paso = (p: Parameters<typeof pasoEnPalabras>[0], estado = "contactado") => pasoEnPalabras(p, estado, ahora);
  assert.deepEqual(paso({ cita: cita("2027-01-04T20:30:00Z"), tarea: tarea("2026-12-28") }), { tono: "atrasado", que: "Volver a llamar", cuando: "Atrasado 2 días" });
  assert.deepEqual(paso({ cita: cita("2026-12-30T20:30:00Z"), tarea: null }), { tono: "hoy", que: "Cita", cuando: "Hoy, 3:30 p. m." });
  assert.equal(paso({ cita: cita("2027-01-04T20:30:00Z"), tarea: tarea("2026-12-31") })!.cuando, "Mañana");
  assert.equal(paso({ cita: cita("2026-12-31T14:00:00Z"), tarea: tarea("2027-01-10") })!.cuando, "Mañana, 9:00 a. m.");
  assert.equal(paso({ cita: null, tarea: tarea(null) })!.cuando, "Sin fecha");
  assert.equal(paso(undefined)!.tono, "nada");
  assert.equal(paso(undefined, "no_calificado"), null, "a quien no califica no hay que hacerle seguimiento");
  // Las 8 p. m. en Bogotá ya son el día siguiente en UTC.
  assert.equal(paso({ cita: cita("2026-12-31T01:00:00Z"), tarea: null })!.cuando, "Hoy, 8:00 p. m.");
});

test("días y horas en palabras", () => {
  assert.equal(diaEnPalabras("2026-12-31", "2026-12-30"), "Mañana");
  assert.match(diaEnPalabras("2027-01-02", "2026-12-30"), /^Sáb 2 ene/);
  assert.deepEqual(["00:15", "12:00", "15:05"].map(horaCorta), ["12:15 a. m.", "12:00 p. m.", "3:05 p. m."]);
  assert.deepEqual(diasCercanos("2027-01-02", 3), ["2027-01-02", "2027-01-04", "2027-01-05"], "sin domingos");
  assert.deepEqual(diasCercanos("2026-12-31", 2), ["2026-12-31", "2027-01-02"], "sin festivos");
});

test("cruces: una cita que empieza cuando termina la otra no se cruza", () => {
  const o = [{ inicio: "2027-01-04T10:00", fin: "2027-01-04T11:00" }];
  assert.equal(seCruza(o, "2027-01-04T11:00", 30), false);
  assert.equal(seCruza(o, "2027-01-04T09:30", 30), false);
  assert.equal(seCruza(o, "2027-01-04T09:45", 30), true);
  assert.equal(seCruza(o, "2027-01-04T10:15", 15), true);
});

test("el nombre completo se reparte en nombre y apellidos", () => {
  for (const [t, n, a] of [["Ana", null, "Ana"], ["Ana Ruiz", "Ana", "Ruiz"], ["Ana Ruiz Gómez", "Ana", "Ruiz Gómez"], ["  Ana María  Ruiz Gómez ", "Ana María", "Ruiz Gómez"]] as const) assert.deepEqual(partirNombre(t), { nombre: n, apellidos: a });
});

test("la cita para compartir", () => {
  const u = new URL(enlaceGoogleCalendar({ asunto: "Demo con Ana & Luz", inicio: "2027-01-04T15:00:00.000Z", fin: "2027-01-04T15:25:00.000Z", lugar: "Meet" }));
  assert.equal(u.searchParams.get("dates"), "20270104T150000Z/20270104T152500Z");
  assert.equal(u.searchParams.get("text"), "Demo con Ana & Luz");
  assert.equal(mensajeDeConfirmacion("Ana Ruiz", "Demo", "2027-01-04T15:00:00.000Z"), "Hola Ana, te confirmo la demo para el lunes, 4 de enero a las 10:00 a. m. ¿Te queda bien?");
});

test("dirección: un filtro con varios valores se limpia", () => {
  const def = obtenerObjeto("candidatos")!;
  const { filtros } = leerEstadoLista(def, { f: JSON.stringify([{ campo: "estado", operador: "en", valor: ["nuevo", 5, "contactado"] }, { campo: "siguiente", operador: "en", valor: ["hoy"] }, { campo: "estado", operador: "en", valor: [] }, { campo: "inventado", operador: "en", valor: ["x"] }]) });
  assert.deepEqual(filtros, [{ campo: "estado", operador: "en", valor: ["nuevo", "contactado"] }, { campo: "siguiente", operador: "en", valor: ["hoy"] }]);
});
