import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before, beforeEach } from "node:test";

// Los leads fríos de Machea pasan a la cola de Camila en vez de quedar como tareas para el equipo.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-camila-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
process.env.AUTH_SECRET = "secreto-de-prueba-0123456789abcdef";
process.env.MACHEA_API_URL = "https://api.prueba.example";
process.env.MACHEA_SERVICIO_SECRETO = "s".repeat(40);
delete process.env.DATABASE_URL;
delete process.env.CRM_EMPRESA_INTERNA;

const MACHEA = "d4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4";
const OTRA = "e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5";
const DUENA = { id: "u-machea", nombre: "Dueña", email: "duena@machea.example", rol: "admin" as const, empresaId: MACHEA };
const AJENA = { id: "u-otra", nombre: "Otra", email: "otra@prueba.example", rol: "admin" as const, empresaId: OTRA };
const AHORA = new Date("2027-01-12T13:00:00Z");

type Modulos = {
  bd: typeof import("@/db/cliente").bd;
  e: typeof import("@/db/esquema");
  diario: typeof import("./diario");
  servicio: typeof import("../quiz/servicio");
  drizzle: typeof import("drizzle-orm");
};
let m: Modulos;
let pedidos: { url: string; cuerpo: { leads: Record<string, unknown>[]; autorizado_por: string; autorizado_en: string } }[] = [];
/** Qué contesta el servidor de mentira para cada lead, por teléfono. */
let contesta: (cuerpo: (typeof pedidos)[number]["cuerpo"]) => { status: number; datos: unknown };

before(async () => {
  const [{ bd }, e, diario, servicio, drizzle, { inicializarOrganizacion }] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/esquema"),
    import("./diario"),
    import("../quiz/servicio"),
    import("drizzle-orm"),
    import("../servidor/inicializar"),
  ]);
  m = { bd, e, diario, servicio, drizzle };
  const db = await bd();
  await db.insert(e.empresas).values([{ id: MACHEA, nombre: "Machea" }, { id: OTRA, nombre: "Boreal" }]);
  for (const u of [DUENA, AJENA]) {
    await db.insert(e.usuarios).values({ id: u.id, empresaId: u.empresaId, name: u.nombre, email: u.email, rol: "admin", emailVerified: true });
    await inicializarOrganizacion(u.id, u.empresaId, u.nombre);
  }
  await db.insert(e.empresaFuentes).values({ empresaId: MACHEA, tipo: "interna", slug: "machea" });
  m.servicio.usarFetchDelServicio(async (url, init) => {
    const cuerpo = JSON.parse(String(init?.body));
    pedidos.push({ url: String(url), cuerpo });
    const r = contesta(cuerpo);
    return new Response(JSON.stringify(r.datos), { status: r.status });
  });
});

after(() => {
  m.servicio.usarFetchDelServicio(null);
  rmSync(carpeta, { recursive: true, force: true });
});

const encolaTodos: typeof contesta = (c) => ({ status: 200, datos: { activo: true, resultados: c.leads.map((l) => ({ ref: l.ref, estado: "en_cola" })) } });

beforeEach(async () => {
  pedidos = [];
  contesta = encolaTodos;
  const db = await m.bd();
  await db.delete(m.e.tareas);
  await db.delete(m.e.candidatos);
  await db.delete(m.e.notificaciones);
});

async function frios(empresaId: string, nombres: string[], mas: Record<string, unknown> = {}) {
  const db = await m.bd();
  const hace = new Date("2026-06-01T12:00:00Z");
  await db.insert(m.e.candidatos).values(nombres.map((n, i) => ({ empresaId, nombre: n, apellidos: "Frío", compania: `Inmobiliaria ${n}`, telefono: `31900300${i}0`, creadoEn: hace, ...mas })));
}

async function correr(empresaId: string, reactivar: Record<string, unknown> = {}) {
  const db = await m.bd();
  const quien = empresaId === MACHEA ? DUENA.id : AJENA.id;
  await db
    .update(m.e.configuracion)
    .set({ automatizaciones: { resumen: { activo: false }, reactivar: { activo: true, camila: true, dias: 90, porDia: 10, autorizadoPor: quien, autorizadoEn: "2027-01-02", ...reactivar } } })
    .where(m.drizzle.eq(m.e.configuracion.empresaId, empresaId));
  return m.diario.correrEmpresa(empresaId, "2027-01-12", AHORA);
}

const tareas = async () => (await m.bd()).select().from(m.e.tareas);

test("los leads fríos de Machea van a la cola de Camila, sin tarea pendiente para nadie, y no se repiten", async () => {
  await frios(MACHEA, ["Uno", "Dos"], { origen: "demo_web" });
  const r = await correr(MACHEA);
  assert.equal(r.camila, 2);
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0]!.url, "https://api.prueba.example/api/servicio/reactivar");
  assert.equal(pedidos[0]!.cuerpo.autorizado_por, "Dueña");
  assert.equal(pedidos[0]!.cuerpo.autorizado_en, "2027-01-02");
  const uno = pedidos[0]!.cuerpo.leads.find((l) => l.nombre === "Uno Frío")!;
  assert.deepEqual([uno.empresa, uno.telefono, uno.pidio_demo], ["Inmobiliaria Uno", "3190030000", true]);

  const hechas = await tareas();
  assert.deepEqual(hechas.map((t) => t.estado), ["completada", "completada"]);
  assert.match(hechas[0]!.asunto, /^Camila va a llamar a /);

  pedidos = [];
  assert.equal((await correr(MACHEA)).camila, 0);
  assert.equal(pedidos.length, 0, "ya no están fríos");
});

test("el WhatsApp a quien no conteste solo se pide si se marcó", async () => {
  await frios(MACHEA, ["Uno"]);
  await correr(MACHEA);
  assert.equal((pedidos[0]!.cuerpo as Record<string, unknown>).whatsapp_tras_intento, null);
  const db = await m.bd();
  await db.delete(m.e.tareas);
  await db.delete(m.e.candidatos);
  pedidos = [];
  await frios(MACHEA, ["Dos"]);
  await correr(MACHEA, { whatsapp: 3 });
  assert.equal((pedidos[0]!.cuerpo as Record<string, unknown>).whatsapp_tras_intento, 3);
});

test("respeta el tope por día", async () => {
  await frios(MACHEA, ["Uno", "Dos", "Tres"]);
  assert.equal((await correr(MACHEA, { porDia: 2 })).camila, 2);
  assert.equal(pedidos[0]!.cuerpo.leads.length, 2);
});

test("a quien el servidor no acepta se le anota el motivo y no se le insiste", async () => {
  await frios(MACHEA, ["Uno"]);
  contesta = (c) => ({ status: 200, datos: { activo: true, resultados: [{ ref: c.leads[0]!.ref, estado: "excluido" }] } });
  assert.equal((await correr(MACHEA)).camila, 0);
  const [t] = await tareas();
  assert.match(t!.asunto, /^Camila no llamó a Uno/);
  assert.match(t!.comentarios ?? "", /pidió que no lo llamen/);
});

test("si Camila está apagada o el servidor no responde, no se anota nada y la dueña se entera", async () => {
  await frios(MACHEA, ["Uno"]);
  for (const respuesta of [{ status: 200, datos: { activo: false, resultados: [] } }, { status: 503, datos: {} }]) {
    contesta = () => respuesta;
    const r = await correr(MACHEA);
    assert.equal(r.camila, 0);
    assert.ok(r.aviso);
  }
  assert.equal((await tareas()).length, 0);
  const avisos = await (await m.bd()).select().from(m.e.notificaciones);
  assert.ok(avisos.some((a) => a.usuarioId === DUENA.id && /Camila/.test(a.titulo)));
});

test("otra empresa no puede mandar sus leads a Camila: se quedan como tareas para su equipo", async () => {
  await frios(OTRA, ["Ajeno"]);
  const r = await correr(OTRA);
  assert.equal(pedidos.length, 0);
  assert.equal(r.camila, 0);
  assert.equal(r.tareas, 1);
});

test("lo que vuelve de Camila cae en el mismo lead: no se crea uno repetido", async () => {
  await frios(MACHEA, ["Uno"], { telefono: "+57 319 003 0099" });
  await correr(MACHEA);
  const db = await m.bd();
  await db.insert(m.e.bandejaLeads).values({
    empresaId: MACHEA,
    origen: "prospecto",
    origenId: "p-1",
    datos: { telefono_digitos: "3190030099", empresa: "Inmobiliaria Uno", estado: "calificado", score: "A", origen: "manual", calificacion: {} },
  });
  const { procesarBandeja } = await import("../servidor/ingesta");
  await procesarBandeja(DUENA, 10);
  const leads = await db.select().from(m.e.candidatos);
  assert.equal(leads.length, 1);
  assert.deepEqual([leads[0]!.estado, leads[0]!.valoracion], ["calificado", "caliente"]);
});
