import assert from "node:assert/strict";
import test from "node:test";
import { charlaVacia, historialDe, paraGuardar, porFecha, tituloDeCharla, vigentes, type Charla, type Mensaje } from "./charlas";
import { gruposDe } from "./seleccion";

const propuesta = (estado: "pendiente" | "hecha") => ({ id: "p1", herramienta: "crear_lead", args: { telefono: "3001234567" }, titulo: "Crear un lead", icono: "UserPlus", lineas: [{ etiqueta: "Celular", valor: "300 123 4567" }], estado });
const charla = (mensajes: Mensaje[], extra: Partial<Charla> = {}): Charla => ({ ...charlaVacia(), actualizada: Date.now(), mensajes, ...extra });

test("la charla guardada no lleva contactos, ni enlaces de una sola vez, ni nada que se pueda confirmar después", () => {
  const g = paraGuardar(
    charla(
      [
        { id: "1", de: "persona", texto: "Crea a Ana, 300 123 4567, ana@correo.example" },
        { id: "2", de: "machi", texto: "Es [T1] de [L1].", propuestas: [propuesta("pendiente"), propuesta("hecha")], copiar: { etiqueta: "Copiar", valor: "https://x.example/unirse/secreto" } },
      ],
      { boveda: { leads: { L1: { id: "x", nombre: "Ana Ruiz" } }, datos: { T1: "301 555 6677" }, cosas: {} } },
    ),
  );
  assert.ok(!/300|301|4567|6677|@|unirse/.test(JSON.stringify({ ...g, id: "", actualizada: 0 })), JSON.stringify(g));
  assert.deepEqual(g.mensajes[1]!.propuestas!.map((p) => p.estado), ["vencida", "hecha"]);
  assert.equal(g.boveda.leads.L1!.nombre, "Ana Ruiz");
});

test("duran 30 días, máximo 30, la más nueva primero", () => {
  const m: Mensaje[] = [{ id: "1", de: "persona", texto: "Hola" }];
  const l = Array.from({ length: 40 }, (_, i) => charla(m, { id: `c${i}`, actualizada: Date.now() - i * 1000 }));
  const v = vigentes([charla(m, { id: "vieja", actualizada: Date.now() - 31 * 86_400_000 }), charla([], { id: "sin" }), ...l.reverse()]);
  assert.equal(v.length, 30);
  assert.equal(v[0]!.id, "c0");
});

test("el título es lo primero que se pidió, y se agrupan por día", () => {
  const ahora = new Date(2026, 11, 30, 15);
  const c = charla([{ id: "1", de: "persona", texto: "Agenda a [L1]" }], { boveda: { leads: { L1: { id: "x", nombre: "Ana Ruiz" } }, datos: {}, cosas: {} }, actualizada: ahora.getTime() });
  assert.equal(tituloDeCharla(c), "Agenda a Ana Ruiz");
  const ayer = { ...c, id: "2", actualizada: ahora.getTime() - 20 * 3_600_000 };
  assert.deepEqual(porFecha([c, ayer], ahora).map((g) => g.grupo), ["Hoy", "Ayer"]);
});

test("a la IA se le cuenta qué pasó con cada tarjeta y no los errores", () => {
  const h = historialDe([
    { id: "1", de: "machi", texto: "Listo", propuestas: [propuesta("hecha"), propuesta("pendiente")] },
    { id: "2", de: "machi", texto: "No pude conectarme", fallo: true },
  ]);
  assert.equal(h.length, 1);
  assert.match(h[0]!.texto, /ya quedó hecho[\s\S]*sin confirmar/);
  assert.ok(!h[0]!.texto.includes("300"));
});

test("cada pregunta trae las acciones de su tema", () => {
  const de = (pregunta: string, previo?: string) => gruposDe({ pregunta, historial: previo ? [{ de: "machi", texto: previo }] : [] });
  assert.ok(de("Invita a Carlos como asesor").includes("equipo"));
  assert.ok(de("Mueve la visita de Laura para el jueves").includes("agenda"));
  assert.ok(de("¿Cuánto gastamos en Facebook?").includes("canales"));
  assert.ok(de("Reactiva los leads fríos").includes("conexiones"));
  assert.ok(de("Cambia el nombre de la empresa").includes("cuenta"));
  assert.ok(de("Hazme un agente de voz").includes("agentes"));
  assert.ok(de("Sí, dale", "Dejé el formulario en borrador. ¿Lo publico?").includes("formularios"), "se entiende por lo anterior");
  assert.ok(de("Cámbiala", "Moví [E1].").includes("agenda"), "por la ficha");
  assert.ok(de("Hola").length === 0);
});
