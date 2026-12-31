import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before, beforeEach } from "node:test";

// Lo que el CRM hace solo: la temperatura con la que entra un lead y la calificación cuando Manuela agenda una cita.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-auto-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
process.env.AUTH_SECRET = "secreto-de-prueba-0123456789abcdef";
delete process.env.DATABASE_URL;

const A = "a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1";
const USUARIO = { id: "u-auto", nombre: "Dueña", email: "auto@prueba.example", rol: "admin" as const, empresaId: A };

type Modulos = {
  bd: typeof import("@/db/cliente").bd;
  e: typeof import("@/db/esquema");
  repo: typeof import("./repositorio");
  ingesta: typeof import("./ingesta");
  lead: typeof import("../formularios/lead");
  validar: typeof import("../formularios/validar");
  plantillas: typeof import("../formularios/plantillas");
  conEmpresa: typeof import("@/db/contexto").conEmpresa;
  drizzle: typeof import("drizzle-orm");
};
let m: Modulos;
let eventosMeta: string[] = [];
const fetchOriginal = globalThis.fetch;

before(async () => {
  const [{ bd }, e, repo, ingesta, lead, validar, plantillas, { conEmpresa }, drizzle, { inicializarOrganizacion }, conexion] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/esquema"),
    import("./repositorio"),
    import("./ingesta"),
    import("../formularios/lead"),
    import("../formularios/validar"),
    import("../formularios/plantillas"),
    import("@/db/contexto"),
    import("drizzle-orm"),
    import("./inicializar"),
    import("../meta/conexion"),
  ]);
  m = { bd, e, repo, ingesta, lead, validar, plantillas, conEmpresa, drizzle };
  const db = await bd();
  await db.insert(e.empresas).values({ id: A, nombre: "Aurora" });
  await db.insert(e.usuarios).values({ id: USUARIO.id, empresaId: A, name: USUARIO.nombre, email: USUARIO.email, rol: "admin", emailVerified: true });
  await inicializarOrganizacion(USUARIO.id, A, "Aurora");
  await conexion.guardarConexion(A, { pixelId: "1234567890123456", token: "EAAB" + "k".repeat(70), codigoPrueba: "", confirma: { usuarioId: USUARIO.id, nombre: USUARIO.nombre } });
  // Meta de mentira: solo se anota qué eventos le llegan.
  globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
    eventosMeta.push(...(JSON.parse(String(init?.body)).data as { event_name: string }[]).map((x) => x.event_name));
    return new Response(JSON.stringify({ events_received: 1 }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
});

beforeEach(() => {
  eventosMeta = [];
});

after(() => {
  globalThis.fetch = fetchOriginal;
  rmSync(carpeta, { recursive: true, force: true });
});

let n = 0;
const tel = () => `31077${String(++n).padStart(5, "0")}`;

/** Llena el formulario de la página de un proyecto, como lo haría una persona. */
async function llenar(digitos: string, respuestas: Record<string, string>) {
  const { config } = m.plantillas.plantillaFormulario("apartamento", "Aurora");
  const v = m.validar.validarEnvio(config, { nombre: "Laura Ríos", telefono: digitos, correo: "laura@prueba.example", ...respuestas }, true);
  assert.ok(v.errores === null, JSON.stringify(v.errores));
  const { candidatoId } = await m.conEmpresa(A, () => m.lead.guardarLead(A, v.envio, "Página de un proyecto", { entrada: "formulario" }), USUARIO);
  return candidatoId;
}

async function lead(id: string) {
  const db = await m.bd();
  const [c] = await db.select().from(m.e.candidatos).where(m.drizzle.eq(m.e.candidatos.id, id));
  return c!;
}

async function tareasDe(id: string) {
  const db = await m.bd();
  return db.select().from(m.e.tareas).where(m.drizzle.eq(m.e.tareas.quienId, id));
}

let filas = 0;
/** Lo que deja la llamada de Manuela en la bandeja. */
async function resultado(digitos: string, datos: Record<string, unknown>, llamada = `call-${++filas}`) {
  const db = await m.bd();
  await db.insert(m.e.bandejaLeads).values({ empresaId: A, origen: "resultado", origenId: llamada, datos: { telefono_digitos: digitos, nombre: "Laura", ...datos } });
  await m.ingesta.procesarBandeja(USUARIO, 50);
}

test("el lead entra con la temperatura que dan sus respuestas, lo dice en la ficha y Meta solo recibe el Lead", async () => {
  const id = await llenar(tel(), { para_cuando: "Lo antes posible", cuota_inicial: "Sí, completa" });
  const c = await lead(id);
  assert.equal(c.valoracion, "caliente");
  assert.match(c.descripcion ?? "", /Temperatura por sus respuestas: caliente/);
  assert.deepEqual(eventosMeta, ["Lead"], "lo que se deduce de su plata no se le cuenta a Meta");

  assert.equal((await lead(await llenar(tel(), { para_cuando: "Solo estoy mirando" }))).valoracion, "frio");
  assert.equal((await lead(await llenar(tel(), {}))).valoracion, null, "sin respuestas no se adivina");
});

test("Manuela agenda una cita: el lead queda calificado solo, la tarea de contactarlo se cierra y Meta se entera una vez", async () => {
  const digitos = tel();
  const id = await llenar(digitos, { para_cuando: "Lo antes posible", cuota_inicial: "Sí, completa" });
  eventosMeta = [];
  const datos = { temperatura_lead: "caliente", cita_agendada: true, fecha_hora_cita: "2027-01-12 10:00", canal_cita: "sala de ventas" };
  await resultado(digitos, datos, "call-cita");

  assert.equal((await lead(id)).estado, "calificado");
  assert.deepEqual([...eventosMeta].sort(), ["LeadCaliente", "LeadCalificado", "Schedule"], "ya estaba caliente: la llamada lo confirma y ahí sí se avisa");
  const tareas = await tareasDe(id);
  assert.equal(tareas.find((t) => t.asunto.startsWith("Contactar a"))!.estado, "completada");
  assert.match(tareas.find((t) => t.asunto === "Calificó")!.comentarios ?? "", /Manuela agendó una cita/);

  // La misma llamada vuelve a la bandeja y entretanto una persona decidió otra cosa: no se pisa ni se repite.
  await m.conEmpresa(A, () => m.repo.actualizar("candidatos", id, { estado: "en_seguimiento" }, USUARIO.id), USUARIO);
  eventosMeta = [];
  const db = await m.bd();
  await db.update(m.e.bandejaLeads).set({ procesadoEn: null, tomadoEn: null }).where(m.drizzle.eq(m.e.bandejaLeads.origenId, "call-cita"));
  await m.ingesta.procesarBandeja(USUARIO, 50);
  assert.equal((await lead(id)).estado, "en_seguimiento");
  assert.deepEqual(eventosMeta, []);
});

test("sin cita no se califica, y lo que una persona ya descartó no revive", async () => {
  const sinCita = tel();
  const uno = await llenar(sinCita, {});
  await resultado(sinCita, { temperatura_lead: "tibio" });
  assert.equal((await lead(uno)).estado, "contactado");

  const descartado = tel();
  const dos = await llenar(descartado, {});
  await m.conEmpresa(A, () => m.repo.actualizar("candidatos", dos, { estado: "no_calificado" }, USUARIO.id), USUARIO);
  await resultado(descartado, { cita_agendada: true, fecha_hora_cita: "2027-01-13 09:00" });
  assert.equal((await lead(dos)).estado, "no_calificado");
});
