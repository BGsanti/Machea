import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { eq } from "drizzle-orm";

const carpeta = mkdtempSync(path.join(tmpdir(), "crm-seguimiento-"));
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

let s: typeof import("./seguimiento-datos");
let repo: typeof import("./repositorio");
let con: <T>(u: U, fn: () => Promise<T>) => Promise<T>;
let esq: typeof import("@/db/esquema");
let db: Awaited<ReturnType<typeof import("@/db/cliente").bd>>;
let f: typeof import("../fechas");

before(async () => {
  const [cliente, contexto, esquema, r, datos, inicializar, fechas] = await Promise.all([
    import("@/db/cliente"), import("@/db/contexto"), import("@/db/esquema"), import("./repositorio"), import("./seguimiento-datos"), import("./inicializar"), import("../fechas"),
  ]);
  db = await cliente.bd();
  con = (u, fn) => contexto.conEmpresa(u.empresaId, fn, u);
  esq = esquema;
  repo = r;
  s = datos;
  f = fechas;
  await db.insert(esq.empresas).values([{ id: E1, nombre: "Aurora" }, { id: E2, nombre: "Otra" }]);
  for (const u of [dueno, ana, beto, lector, otra]) await db.insert(esq.usuarios).values({ id: u.id, empresaId: u.empresaId, name: u.nombre, email: u.email, rol: u.rol, emailVerified: true });
  await inicializar.inicializarOrganizacion(dueno.id, E1, "Aurora");
  await inicializar.inicializarOrganizacion(otra.id, E2, "Otra");
});
after(() => rmSync(carpeta, { recursive: true, force: true }));

let n = 3_000_000_000;
const lead = (d: Record<string, unknown> = {}, u = dueno) => con(u, () => repo.crear("candidatos", { nombre: "Luz", apellidos: `Mora ${++n}`, telefono: `+57${n}`, ...d }, u.id));
const leer = (id: string) => con(dueno, () => repo.obtener("candidatos", id));
const tareasDe = (id: string) => db.select().from(esq.tareas).where(eq(esq.tareas.quienId, id));
const cuantos = async (u = dueno) => (await con(u, () => repo.listar("candidatos", { vista: repo.SIN_VISTA, usuarioId: u.id }))).total;
/** Cada prueba en su propio día, para que las citas de una no se crucen con las de otra. */
let dia = 5;
const otroDia = () => f.hoyMas(++dia);
const pedir = (quien: import("./seguimiento-datos").Quien, inicio: string, u = dueno, extra = {}) => con(u, () => s.agendar({ quien, inicio, minutos: 30, tipo: "Visita", ...extra }, u));

test("cita con un lead que ya está: queda contactado y sin llamadas pendientes", async () => {
  const id = await lead();
  await con(dueno, () => repo.crear("tareas", { asunto: "Volver a llamar", tipo: "llamada", estado: "no_iniciada", quienObjeto: "candidatos", quienId: id }, dueno.id));
  await con(dueno, () => repo.crear("tareas", { asunto: "Enviar plano", tipo: "tarea", estado: "no_iniciada", quienObjeto: "candidatos", quienId: id }, dueno.id));
  const r = await pedir({ tipo: "lead", id }, `${otroDia()}T10:00`, dueno, { lugar: "Sala", nota: "Trae a la mamá" });
  assert.ok(r.ok);
  assert.match(r.asunto, /^Visita con Luz Mora/);
  assert.equal((await leer(id))!.estado, "contactado");
  const t = await tareasDe(id);
  assert.deepEqual([t.find((x) => x.asunto === "Volver a llamar")!.estado, t.find((x) => x.asunto === "Enviar plano")!.estado], ["completada", "no_iniciada"]);
  const paso = (await con(dueno, () => s.proximosPasos([id])))[id]!;
  assert.deepEqual([paso.cita?.minutos, paso.tarea?.asunto], [30, "Enviar plano"]);
});

test("cita con alguien nuevo: se crea el lead; si ya estaba, no se repite", async () => {
  const d = otroDia();
  const r = await pedir({ tipo: "nuevo", nombre: "Pedro Pérez", telefono: "315 000 1122" }, `${d}T10:00`);
  assert.ok(r.ok && r.leadId);
  const l = (await leer(r.leadId))!;
  assert.deepEqual([l.nombre, l.apellidos, l.estado], ["Pedro", "Pérez", "contactado"]);
  const antes = await cuantos();
  const otro = await pedir({ tipo: "nuevo", nombre: "Pedro P", telefono: "+57 (315) 000-1122" }, `${d}T15:00`);
  assert.ok(!otro.ok);
  assert.equal(otro.existe?.id, r.leadId);
  assert.equal(await cuantos(), antes);
});

test("lo que está mal se dice antes de crear nada", async () => {
  const d = otroDia();
  const antes = await cuantos();
  const campo = async (q: import("./seguimiento-datos").Quien, inicio: string) => {
    const r = await pedir(q, inicio);
    return r.ok ? "ok" : r.campo;
  };
  assert.equal(await campo({ tipo: "nuevo", nombre: " " }, `${d}T10:00`), "nombre");
  assert.equal(await campo({ tipo: "nuevo", nombre: "Ana", telefono: "12" }, `${d}T10:00`), "telefono");
  assert.equal(await campo({ tipo: "nuevo", nombre: "Ana" }, "2020-01-01T10:00"), "inicio");
  assert.equal(await campo({ tipo: "nuevo", nombre: "Ana" }, `${d}T`), "inicio");
  assert.equal(await campo({ tipo: "lead", id: "x" }, `${d}T10:00`), "quien");
  assert.equal(await cuantos(), antes);
});

test("si se cruza avisa, y se puede agendar igual", async () => {
  const d = otroDia();
  const id = await lead();
  assert.ok((await pedir({ tipo: "lead", id }, `${d}T10:00`)).ok);
  const antes = await cuantos();
  const r = await pedir({ tipo: "nuevo", nombre: "Otra Persona" }, `${d}T10:15`);
  assert.ok(!r.ok && r.cruce);
  assert.equal(await cuantos(), antes, "el lead no se crea si la cita no quedó");
  assert.ok((await pedir({ tipo: "lead", id }, `${d}T10:30`)).ok, "seguida, no se cruza");
  assert.ok((await pedir({ tipo: "lead", id }, `${d}T10:15`, dueno, { aunqueSeCruce: true })).ok);
  assert.equal((await con(dueno, () => s.ocupadasEl(d, null, dueno))).length, 3);
  assert.equal((await con(ana, () => s.ocupadasEl(d, dueno.id, ana))).length, 0, "una asesora solo mira sus horas");
});

test("permisos: cada quien con lo suyo", async () => {
  const d = otroDia();
  const deBeto = await lead({ propietarioId: beto.id, telefono: "+573159990001" });
  assert.equal((await pedir({ tipo: "lead", id: deBeto }, `${d}T10:00`, ana)).ok, false);
  const repetido = await pedir({ tipo: "nuevo", nombre: "Luz", telefono: "3159990001" }, `${d}T10:00`, ana);
  assert.ok(!repetido.ok && !repetido.existe, "dice que lo lleva otra persona, sin decir cuál es");
  assert.equal((await pedir({ tipo: "lead", id: deBeto }, `${d}T10:00`, otra)).ok, false);
  await assert.rejects(pedir({ tipo: "nuevo", nombre: "Nadie" }, `${d}T10:00`, lector));
  await assert.rejects(con(ana, () => s.programarPaso(deBeto, f.hoyMas(1), null, ana)));
  assert.deepEqual((await con(otra, () => s.buscarPersonas("Luz", otra))).length, 0);
  assert.equal((await con(ana, () => s.buscarPersonas("3159990001", ana))).length, 0);
  assert.equal((await con(beto, () => s.buscarPersonas("315 999", beto)))[0]?.id, deBeto);
  assert.deepEqual(await con(otra, () => s.proximosPasos([deBeto])), {});
});

test("dejar el siguiente paso mueve la llamada que había: nunca quedan dos", async () => {
  const id = await lead();
  await con(dueno, () => s.programarPaso(id, f.hoyMas(1), "Volver a llamar", dueno));
  await con(dueno, () => s.programarPaso(id, f.hoyMas(7), null, dueno));
  const abiertas = (await tareasDe(id)).filter((t) => t.estado !== "completada" && t.tipo === "llamada");
  assert.deepEqual(abiertas.map((t) => [t.asunto, t.fechaVencimiento]), [["Volver a llamar", f.hoyMas(7)]]);
  await assert.rejects(con(dueno, () => s.programarPaso(id, f.hoyMas(-1), null, dueno)));
});

test("cambiar la hora de una cita", async () => {
  const d = otroDia();
  const id = await lead();
  const r = await pedir({ tipo: "lead", id }, `${d}T10:00`);
  assert.ok(r.ok && r.eventoId);
  const mover = (u: U, inicio: string) => con(u, () => s.mover(r.eventoId!, inicio, 45, false, u));
  assert.equal((await mover(dueno, `${d}T10:15`)).ok, true, "no se cruza consigo misma");
  assert.equal((await mover(otra, `${d}T12:00`)).ok, false);
  assert.equal((await mover(dueno, "2020-01-01T10:00")).ok, false);
  assert.equal((await con(dueno, () => s.proximosPasos([id])))[id]!.cita!.minutos, 45);
});

test("cómo salió la cita: anota, deja lo que sigue y se puede deshacer", async () => {
  const id = await lead({ propietarioId: ana.id });
  const hace = (h: number) => new Date(Date.now() - h * 3_600_000);
  const evento = await con(ana, () => repo.crear("eventos", { asunto: "Visita", inicio: hace(3), fin: hace(2), quienObjeto: "candidatos", quienId: id }, ana.id));
  const pendientes = (u: U) => con(u, async () => (await s.citasPorCerrar(u)).map((c) => c.id));
  assert.deepEqual([await pendientes(ana), await pendientes(beto), await pendientes(otra)], [[evento], [], []]);
  const antes = (await tareasDe(id)).length;
  const d = await con(ana, () => s.anotarResultado(evento, "asistio", ana));
  assert.equal((await leer(id))!.estado, "en_seguimiento");
  assert.deepEqual(await pendientes(ana), []);
  assert.equal((await con(ana, () => s.proximosPasos([id])))[id]!.tarea?.asunto, "Hacer seguimiento después de la cita");
  await assert.rejects(con(ana, () => s.anotarResultado(evento, "no_asistio", ana)));
  await assert.rejects(con(otra, () => s.deshacerResultado(d, otra)));
  await con(ana, () => s.deshacerResultado(d, ana));
  assert.equal((await leer(id))!.estado, "nuevo");
  assert.equal((await tareasDe(id)).length, antes);
  assert.deepEqual(await pendientes(ana), [evento]);
});

test("filtros: varios a la vez, sin asesor, próximo paso y cuándo llegó", async () => {
  const marca = "filtrable";
  const nuevo = (d: Record<string, unknown>) => lead({ interes: marca, ...d });
  const limpio = async (id: string) => db.delete(esq.tareas).where(eq(esq.tareas.quienId, id));
  const atrasado = await nuevo({ propietarioId: ana.id });
  const despues = await nuevo({ estado: "contactado", propietarioId: beto.id });
  const nada = await nuevo({ estado: "calificado" });
  const viejo = await nuevo({ estado: "no_calificado" });
  for (const id of [atrasado, despues, nada, viejo]) await limpio(id);
  await db.update(esq.candidatos).set({ propietarioId: null }).where(eq(esq.candidatos.id, nada));
  await db.update(esq.candidatos).set({ creadoEn: new Date(Date.now() - 40 * 864e5) }).where(eq(esq.candidatos.id, viejo));
  await con(dueno, () => repo.crear("tareas", { asunto: "x", estado: "no_iniciada", fechaVencimiento: f.hoyMas(-2), quienObjeto: "candidatos", quienId: atrasado }, dueno.id));
  await con(dueno, () => repo.crear("tareas", { asunto: "x", estado: "no_iniciada", fechaVencimiento: f.hoyMas(4), quienObjeto: "candidatos", quienId: despues }, dueno.id));
  const ver = async (campo: string, valor: string[]) =>
    (await con(dueno, () => repo.listar("candidatos", { vista: repo.SIN_VISTA, q: marca, usuarioId: dueno.id, filtros: [{ campo, operador: "en", valor }] }))).filas.map((x) => x.id).sort();
  const son = (...ids: string[]) => ids.sort();
  assert.deepEqual(await ver("estado", ["nuevo", "contactado"]), son(atrasado, despues));
  assert.deepEqual(await ver("propietarioId", ["ninguno"]), son(nada));
  assert.deepEqual(await ver("propietarioId", ["ninguno", ana.id]), son(nada, atrasado));
  assert.deepEqual(await ver("siguiente", ["atrasado"]), son(atrasado));
  assert.deepEqual(await ver("siguiente", ["hoy"]), son(atrasado));
  assert.deepEqual(await ver("siguiente", ["despues"]), son(despues));
  assert.deepEqual(await ver("siguiente", ["nada"]), son(nada), "a los no calificados no se les pide próximo paso");
  assert.deepEqual(await ver("siguiente", ["nada", "despues"]), son(nada, despues));
  assert.deepEqual(await ver("llego", ["antes"]), son(viejo));
  assert.deepEqual(await ver("llego", ["hoy"]), son(atrasado, despues, nada));
  assert.deepEqual(await ver("siguiente", ["inventado"]), []);
  const opciones = (campo: import("./seguimiento-datos").CampoFiltro, filtros: import("../tipos").Condicion[] = []) => con(dueno, () => s.opcionesDe(campo, { vista: repo.SIN_VISTA, q: marca, filtros }, dueno.id));
  const total = (l: { valor: string; total: number }[], v: string) => l.find((x) => x.valor === v)?.total;
  assert.equal(total(await opciones("siguiente"), "nada"), 1);
  assert.equal(total(await opciones("propietarioId"), "ninguno"), 1);
  assert.equal(total(await opciones("propietarioId"), ana.id), 1);
  const cruzado = await opciones("estado", [{ campo: "siguiente", operador: "en", valor: ["atrasado"] }, { campo: "estado", operador: "en", valor: ["contactado"] }]);
  assert.deepEqual([total(cruzado, "nuevo"), total(cruzado, "contactado")], [1, 0], "cuenta con los otros filtros, no con el propio");
  for (const v of ["para_hoy", "sin_paso"]) assert.ok((await con(dueno, () => repo.listar("candidatos", { vista: v, usuarioId: dueno.id }))).total > 0, v);
});

test("una empresa de Prospección pasa a lead al agendarle la demo", async () => {
  await db.update(esq.configuracion).set({ perfil: "machea" }).where(eq(esq.configuracion.empresaId, E1));
  const [p] = await db.insert(esq.prospectos).values({ empresaId: E1, nombre: "Constructora Ánfora", clave: "anfora", telefonos: ["6011234567"] }).returning();
  const [no] = await db.insert(esq.prospectos).values({ empresaId: E1, nombre: "Constructora No Molestar", clave: "nomolestar", noContactar: true }).returning();
  const hallados = await con(dueno, () => s.buscarPersonas("constructora an", dueno));
  assert.deepEqual(hallados.map((x) => [x.tipo, x.id]), [["prospecto", p!.id]]);
  const d = otroDia();
  const r = await pedir({ tipo: "prospecto", id: p!.id }, `${d}T10:00`, dueno, { tipo: "Demo", minutos: 25 });
  assert.ok(r.ok && r.leadId, r.ok ? "" : r.mensaje);
  assert.equal((await con(dueno, () => s.proximosPasos([r.leadId!])))[r.leadId!]!.cita?.minutos, 25);
  const [despues] = await db.select().from(esq.prospectos).where(eq(esq.prospectos.id, p!.id));
  assert.deepEqual([despues!.estado, despues!.candidatoId], ["demo", r.leadId]);
  assert.equal((await pedir({ tipo: "prospecto", id: no!.id }, `${d}T12:00`)).ok, false);
});
