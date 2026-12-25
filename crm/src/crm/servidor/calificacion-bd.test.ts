import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { and, eq } from "drizzle-orm";

const carpeta = mkdtempSync(path.join(tmpdir(), "crm-calificar-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
delete process.env.DATABASE_URL;

type U = import("@/db/contexto").Usuario;
const E1 = "11111111-1111-4111-8111-111111111111";
const E2 = "22222222-2222-4222-8222-222222222222";
const usuario = (n: string, rol: string, empresaId = E1): U => ({ id: `u-${n}`, nombre: n, email: `${n}@prueba.example`, rol, empresaId });
const dueno = usuario("dueno", "admin");
const ana = usuario("ana", "asesor");
const beto = usuario("beto", "asesor");
const lector = usuario("lector", "lectura");
const otra = usuario("otra", "admin", E2);

let c: typeof import("./calificacion-datos");
let repo: typeof import("./repositorio");
let con: <T>(u: U, fn: () => Promise<T>) => Promise<T>;
let esq: typeof import("@/db/esquema");
let db: Awaited<ReturnType<typeof import("@/db/cliente").bd>>;
let fechas: typeof import("../fechas");

before(async () => {
  const [cliente, contexto, esquema, r, datos, inicializar, f] = await Promise.all([
    import("@/db/cliente"), import("@/db/contexto"), import("@/db/esquema"), import("./repositorio"), import("./calificacion-datos"), import("./inicializar"), import("../fechas"),
  ]);
  db = await cliente.bd();
  con = (u, fn) => contexto.conEmpresa(u.empresaId, fn, u);
  esq = esquema;
  repo = r;
  c = datos;
  fechas = f;
  await db.insert(esq.empresas).values([{ id: E1, nombre: "Aurora" }, { id: E2, nombre: "Otra" }]);
  for (const u of [dueno, ana, beto, lector, otra]) await db.insert(esq.usuarios).values({ id: u.id, empresaId: u.empresaId, name: u.nombre, email: u.email, rol: u.rol, emailVerified: true });
  await inicializar.inicializarOrganizacion(dueno.id, E1, "Aurora");
  await inicializar.inicializarOrganizacion(otra.id, E2, "Otra");
});
after(() => rmSync(carpeta, { recursive: true, force: true }));

const lead = (d: Record<string, unknown> = {}, u = dueno) => con(u, () => repo.crear("candidatos", { nombre: "Luz", apellidos: "Mora", telefono: "+573001112233", ...d }, u.id));
const leer = (id: string) => con(dueno, () => repo.obtener("candidatos", id));
const tareasDe = (id: string) => db.select().from(esq.tareas).where(and(eq(esq.tareas.empresaId, E1), eq(esq.tareas.quienId, id)));
const pendientes = (u: U, cola: "todos" | "calientes" | "nuevos" | "seguimiento" = "todos", fuera: string[] = [], primero?: string) => con(u, () => c.siguientesPorCalificar(cola, fuera, 20, primero));

test("«Sí califica» lo pasa a calificado, cierra lo pendiente y deja escrito quién lo dijo", async () => {
  const id = await lead({ propietarioId: ana.id });
  await con(dueno, () => repo.crear("tareas", { asunto: "Contactar a Luz", tipo: "llamada", estado: "no_iniciada", quienObjeto: "candidatos", quienId: id, propietarioId: ana.id }, dueno.id));
  await con(ana, () => c.aplicarDecision(id, "si", { nota: "Tiene subsidio" }, ana.id));
  assert.equal((await leer(id))!.estado, "calificado");
  assert.ok((await leer(id))!.primerContactoEn, "cuenta como contactado");
  const t = await tareasDe(id);
  assert.ok(t.every((x) => x.estado === "completada"));
  const r = await con(ana, () => c.resumenCalificacion(id));
  assert.deepEqual([r.decision?.si, r.decision?.quien, r.decision?.nota, r.cita], [true, "ana", "Tiene subsidio", null]);
});

test("«No califica» guarda el motivo, y «Deshacer» deja todo como estaba", async () => {
  const id = await lead();
  const tarea = await con(dueno, () => repo.crear("tareas", { asunto: "Contactar a Luz", tipo: "llamada", estado: "no_iniciada", quienObjeto: "candidatos", quienId: id }, dueno.id));
  const antes = (await tareasDe(id)).length;
  const d = await con(dueno, () => c.aplicarDecision(id, "no", { motivo: "presupuesto" }, dueno.id));
  assert.equal((await con(dueno, () => c.resumenCalificacion(id))).decision?.motivo, "no le alcanza");
  await con(dueno, () => c.revertirDecision(d, dueno.id));
  const l = (await leer(id))!;
  assert.deepEqual([l.estado, l.primerContactoEn], ["nuevo", null], "vuelve a contar como sin contactar");
  const t = await tareasDe(id);
  assert.equal(t.length, antes);
  assert.equal(t.find((x) => x.id === tarea)!.estado, "no_iniciada");
});

test("«Deshacer» no pisa lo que otra persona ya cambió ni acepta marcas ajenas", async () => {
  const id = await lead();
  const d = await con(dueno, () => c.aplicarDecision(id, "si", {}, dueno.id));
  await con(dueno, () => repo.actualizar("candidatos", id, { estado: "en_seguimiento" }, dueno.id));
  await assert.rejects(con(dueno, () => c.revertirDecision(d, dueno.id)), /ya cambió/);
  await assert.rejects(con(dueno, () => c.revertirDecision({ ...d, marca: "%" }, dueno.id)), /No se puede/);
  await assert.rejects(con(dueno, () => c.revertirDecision({ ...d, estadoAnterior: "inventado" }, dueno.id)), /No se puede/);
});

test("«Más adelante» y «No contestó» lo sacan de la fila hasta el día acordado", async () => {
  const luego = await lead({ nombre: "Luego" });
  const noc = await lead({ nombre: "Nocontesta" });
  await con(dueno, () => c.aplicarDecision(luego, "seguimiento", { dias: 7 }, dueno.id));
  await con(dueno, () => c.aplicarDecision(noc, "no_contesto", {}, dueno.id));
  assert.deepEqual([(await leer(luego))!.estado, (await leer(noc))!.estado], ["en_seguimiento", "contactado"]);
  assert.equal((await tareasDe(luego)).find((t) => t.estado !== "completada")!.fechaVencimiento, fechas.hoyMas(7));
  let ids = (await pendientes(dueno)).map((l) => l.id);
  assert.ok(!ids.includes(luego) && !ids.includes(noc));
  // Llega el día: vuelven solos, con los intentos a la vista.
  await db.update(esq.tareas).set({ fechaVencimiento: fechas.fechaLocal() }).where(eq(esq.tareas.empresaId, E1));
  const fila = await pendientes(dueno);
  ids = fila.map((l) => l.id);
  assert.ok(ids.includes(luego) && ids.includes(noc));
  assert.equal(fila.find((l) => l.id === noc)!.intentos, 1);
});

test("la fila: calientes primero, sin decididos, sin quienes pidieron no ser contactados ni los traídos de otro CRM", async () => {
  const frio = await lead({ nombre: "Frio", valoracion: "frio" });
  const caliente = await lead({ nombre: "Caliente", valoracion: "caliente", respuestas: [{ clave: "a", etiqueta: "Presupuesto", valor: "200 millones" }] });
  const no = await lead({ nombre: "Nocontactar" });
  const viejo = await lead({ nombre: "Viejo" });
  await db.update(esq.candidatos).set({ noContactar: true }).where(eq(esq.candidatos.id, no));
  await db.update(esq.candidatos).set({ migradoDe: "hubspot" }).where(eq(esq.candidatos.id, viejo));
  const fila = await pendientes(dueno);
  const ids = fila.map((l) => l.id);
  assert.equal(ids[0], caliente);
  assert.deepEqual(fila[0]!.respuestas, [{ etiqueta: "Presupuesto", valor: "200 millones" }]);
  assert.ok(ids.includes(frio) && !ids.includes(no) && !ids.includes(viejo));
  assert.ok(fila.every((l) => !["calificado", "no_calificado"].includes(l.estado)));
  assert.equal((await pendientes(dueno, "calientes")).length, 1);
  assert.equal((await pendientes(dueno, "todos", [caliente]))[0]!.id === caliente, false);
  assert.equal((await pendientes(dueno, "todos", [], frio))[0]!.id, frio, "el que se pidió va primero");
  assert.ok((await pendientes(dueno, "todos", ["x'); drop table crm.tareas; --"])).length > 0);
  const n = await con(dueno, () => c.contarPorCalificar());
  assert.equal(n.todos, fila.length);
  assert.equal(n.calientes, 1);
});

test("un asesor solo ve y decide lo suyo; quien consulta no decide; otra empresa no existe", async () => {
  const deAna = await lead({ nombre: "Deana", propietarioId: ana.id });
  assert.ok((await pendientes(ana)).some((l) => l.id === deAna));
  assert.ok(!(await pendientes(beto)).some((l) => l.id === deAna));
  assert.ok(!(await pendientes(beto, "todos", [], deAna)).some((l) => l.id === deAna), "ni pidiéndolo por su id");
  await assert.rejects(con(beto, () => c.aplicarDecision(deAna, "si", {}, beto.id)));
  await assert.rejects(con(lector, () => c.aplicarDecision(deAna, "si", {}, lector.id)));
  await assert.rejects(con(otra, () => c.aplicarDecision(deAna, "si", {}, otra.id)));
  assert.equal((await pendientes(otra)).length, 0);
  assert.equal((await leer(deAna))!.estado, "nuevo");
});

test("calificados sin cita: salen al ponerles una, y un asesor solo ve los suyos", async () => {
  const id = await lead({ nombre: "Listo", propietarioId: ana.id });
  await con(ana, () => c.aplicarDecision(id, "si", {}, ana.id));
  const deAna = await con(ana, () => c.calificadosSinCita(50));
  assert.ok(deAna.leads.some((l) => l.id === id));
  assert.ok(!(await con(beto, () => c.calificadosSinCita(50))).leads.some((l) => l.id === id));
  const inicio = new Date(Date.now() + 864e5);
  await con(ana, () => repo.crear("eventos", { asunto: "Cita", inicio, fin: new Date(inicio.getTime() + 36e5), quienObjeto: "candidatos", quienId: id }, ana.id));
  assert.ok(!(await con(ana, () => c.calificadosSinCita(50))).leads.some((l) => l.id === id));
  assert.equal((await con(ana, () => c.proximasCitas([id])))[id], inicio.toISOString());
  assert.equal((await con(ana, () => c.resumenCalificacion(id))).cita?.inicio, inicio.toISOString());
});

test("los números de las pestañas cuentan lo mismo que la lista", async () => {
  const n = await con(dueno, () => c.contarVistas("candidatos", ["abiertos", "por_calificar", "calificados"], dueno.id));
  for (const v of Object.keys(n)) assert.equal(n[v], (await con(dueno, () => repo.listar("candidatos", { vista: v, usuarioId: dueno.id }))).total, v);
  assert.ok(n.calificados! > 0 && n.por_calificar! > 0);
});
