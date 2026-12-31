import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

// Prospección y Camila sobre la base completa (CRM + migraciones de Supabase): repartir, encolar, sacar y lo que vuelve de las llamadas.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-camila-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
process.env.AUTH_SECRET = "secreto-de-prueba-0123456789abcdef";
delete process.env.DATABASE_URL;

const A = "a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1";
const B = "b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2";
const DUENA = { id: "u-a", nombre: "Dueña", email: "a@prueba.example", rol: "admin" as const, empresaId: A };
const VENDE = { id: "u-li", nombre: "LinkedIn", email: "li@prueba.example", rol: "asesor" as const, empresaId: A };

async function cargar() {
  const [cliente, e, ini, datos, o, reg, { conEmpresa }, cola, ingesta, lote] = await Promise.all([import("@/db/cliente"), import("@/db/esquema"), import("../servidor/inicializar"), import("./datos"), import("drizzle-orm"), import("./registro"), import("@/db/contexto"), import("./camila"), import("../servidor/ingesta"), import("./lote")]);
  return { ...cliente, e, ini, datos, o, reg, conEmpresa, cola, ingesta, lote };
}
let m: Awaited<ReturnType<typeof cargar>>;
let db: Awaited<ReturnType<(typeof m)["bd"]>>;
const filas = async <T extends Record<string, unknown>>(q: string) => (await db.execute<T>(m.o.sql.raw(q))).rows;
const enCola = async (tel: string) => (await filas<{ estado: string; dia: string }>(`select estado, (proximo_intento at time zone 'America/Bogota')::date::text as dia from public.prospectos where telefono = '${tel}'`))[0];
const ver = async (nombre: string) => (await db.select().from(m.e.prospectos).where(m.o.and(m.o.eq(m.e.prospectos.empresaId, A), m.o.eq(m.e.prospectos.nombre, nombre))))[0]!;
const crear = async (nombre: string, tel: string, extra: object = {}) => (await db.insert(m.e.prospectos).values({ empresaId: A, nombre, clave: nombre.toLowerCase(), telefonos: [tel], propietarioId: "u-a", ...extra }).returning())[0]!;
const anotar = (nombre: string, canal: "linkedin" | "correo", resultado: "enviado" | "respondio" | "no_contactar", u: typeof DUENA | typeof VENDE = DUENA) => ver(nombre).then((p) => m.reg.anotarContacto(db, u, p.id, { canal, resultado, nota: null }));
const bandeja = () => m.ingesta.procesarBandeja(DUENA, 100);
/** Lo que hace el backend cuando termina una llamada: la guarda y actualiza el prospecto. */
const termina = async (tel: string, estado: string, analisis: object, sinContacto = false, proximo: string | null = null) => {
  await filas(`insert into public.llamadas_captacion (prospecto_id, call_id, sin_contacto, resumen, analisis) select id, 'call-${tel}-${estado}', ${sinContacto}, 'Resumen de la llamada', '${JSON.stringify(analisis)}'::jsonb from public.prospectos where telefono = '${tel}'`);
  await filas(`update public.prospectos set estado = '${estado}', intentos = intentos + 1, proximo_intento = ${proximo ? `'${proximo}'` : "null"} where telefono = '${tel}'`);
};

before(async () => {
  m = await cargar();
  db = await m.bd();
  const pg = (m.bdSinEsperar() as unknown as { $client: { exec: (s: string) => Promise<unknown> } }).$client;
  await pg.exec(`do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role'] loop if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I', r); end if; end loop; if not exists (select 1 from pg_roles where rolname = 'postgres') then create role postgres superuser; end if; end $$;`);
  const dir = path.join(process.cwd(), "..", "supabase", "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) await pg.exec(readFileSync(path.join(dir, f), "utf8"));
  await db.insert(m.e.empresas).values([{ id: A, nombre: "Machea" }, { id: B, nombre: "Otra" }]);
  await db.insert(m.e.usuarios).values([
    { id: "u-a", empresaId: A, name: "Dueña", email: "a@prueba.example", rol: "admin", emailVerified: true },
    { id: "u-li", empresaId: A, name: "LinkedIn", email: "li@prueba.example", rol: "asesor", emailVerified: true },
  ]);
  await m.ini.inicializarOrganizacion("u-a", A, "Machea");
  await filas(`insert into crm.empresa_fuentes (empresa_id, tipo, slug) values ('${A}', 'interna', 'machea')`);
  await db.update(m.e.configuracion).set({ prospeccion: { linkedin: "u-li", correo: "u-a", llamada: "camila" } }).where(m.o.eq(m.e.configuracion.empresaId, A));
});
after(() => rmSync(carpeta, { recursive: true, force: true }));

test("la secuencia pasa sola de LinkedIn a correo y a la cola de Camila, cada una con su responsable", { timeout: 30_000 }, async () => {
  await crear("Secuencia", "3105550101", { correos: ["a@uno.example"], propietarioId: "u-li" });
  assert.equal((await anotar("Secuencia", "linkedin", "enviado", VENDE)).ok, true);
  assert.equal((await ver("Secuencia")).propietarioId, "u-li");
  await anotar("Secuencia", "linkedin", "enviado", VENDE);
  assert.equal((await ver("Secuencia")).propietarioId, "u-a");
  assert.equal((await m.datos.listarProspectos(VENDE)).some((p) => p.nombre === "Secuencia"), true, "sigue viendo la que contactó");
  await anotar("Secuencia", "correo", "enviado");
  const p = await ver("Secuencia");
  assert.ok(p.conCamilaEn);
  assert.deepEqual(await enCola("3105550101"), { estado: "en_cola", dia: p.proximoEn });
  await bandeja();
  assert.equal((await ver("Secuencia")).candidatoId, null, "por llamar no es un lead");
  assert.equal((await db.select().from(m.e.candidatos).where(m.o.eq(m.e.candidatos.compania, "Secuencia"))).length, 0);
});

test("si responde por LinkedIn sale de la cola y vuelve a quien lleva LinkedIn; deshacer la devuelve", { timeout: 30_000 }, async () => {
  await anotar("Secuencia", "linkedin", "respondio");
  let p = await ver("Secuencia");
  assert.deepEqual([p.estado, p.propietarioId, p.conCamilaEn, (await enCola("3105550101"))!.estado], ["respondio", "u-li", null, "contactado"]);
  await m.reg.deshacerUltimo(db, DUENA, p.id);
  p = await ver("Secuencia");
  assert.deepEqual([p.estado, p.propietarioId, Boolean(p.conCamilaEn), (await enCola("3105550101"))!.estado], ["en_secuencia", "u-a", true, "en_cola"]);
});

test("«no contactar» excluye el número para todos los agentes, y deshacer solo quita esa exclusión", { timeout: 30_000 }, async () => {
  await anotar("Secuencia", "correo", "no_contactar");
  assert.equal((await enCola("3105550101"))!.estado, "no_contactar");
  assert.equal((await filas("select 1 from public.contactos_excluidos where telefono_digitos = '3105550101'")).length, 1);
  await m.reg.deshacerUltimo(db, DUENA, (await ver("Secuencia")).id);
  assert.equal((await filas("select 1 from public.contactos_excluidos where telefono_digitos = '3105550101'")).length, 0);
  assert.equal((await enCola("3105550101"))!.estado, "en_cola");
  // La que pidió la persona a un agente no se puede poner en la cola.
  await filas("insert into public.contactos_excluidos (telefono_digitos, origen) values ('3105550102', 'camila')");
  const p = await crear("Excluida", "3105550102");
  assert.equal(await m.cola.encolar(db, A, p, "2027-01-05"), "excluido");
});

test("la cola solo acepta teléfonos de la empresa y solo de la cuenta de Machea", { timeout: 30_000 }, async () => {
  const p = await crear("Ajena", "3105550103");
  assert.equal(await m.cola.encolar(db, A, { id: p.id, telefonos: ["3105550999"] }, "2027-01-05"), "sin_telefono");
  assert.equal(await m.cola.encolar(db, B, p, "2027-01-05"), "sin_permiso");
  assert.equal(await enCola("3105550103"), undefined);
  assert.deepEqual(await filas("select has_function_privilege('anon', 'crm.camila_encolar(uuid,uuid,text,date)', 'execute') as a, has_function_privilege('crm_app', 'crm.camila_encolar(uuid,uuid,text,date)', 'execute') as b"), [{ a: false, b: true }]);
});

test("no contestó: queda en el historial y con la nueva fecha; al tercer intento, sin respuesta", { timeout: 30_000 }, async () => {
  const p = await crear("No contesta", "3105550104", { estado: "en_secuencia", paso: 3, proximoEn: "2027-01-05", conCamilaEn: new Date() });
  assert.equal(await m.cola.encolar(db, A, p, "2027-01-05"), "en_cola");
  await termina("3105550104", "en_cola", {}, true, "2027-01-06T08:05:00-05:00");
  await bandeja();
  assert.equal((await ver("No contesta")).proximoEn, "2027-01-06");
  await termina("3105550104", "sin_respuesta", {}, true);
  await bandeja();
  const f = await ver("No contesta");
  assert.deepEqual([f.estado, f.conCamilaEn, f.candidatoId], ["sin_respuesta", null, null]);
  assert.deepEqual((await m.datos.historialDe(DUENA, f.id)).map((h) => h.resultado), ["no_contesto", "no_contesto"]);
});

test("agendó demo con Camila: pasa a Leads una sola vez, con su dueño y la cita", { timeout: 30_000 }, async () => {
  const p = await crear("Con demo", "3105550105", { estado: "en_secuencia", paso: 3, proximoEn: "2027-01-05", conCamilaEn: new Date(), propietarioId: "u-li" });
  await m.cola.encolar(db, A, p, "2027-01-05");
  await bandeja();
  await termina("3105550105", "demo_agendada", { demo_agendada: true, interes: "alto" });
  await filas("insert into public.citas (prospecto_id, tipo, inicio) select id, 'demo', '2027-01-12T15:00:00-05:00' from public.prospectos where telefono = '3105550105'");
  await bandeja();
  await filas("update public.prospectos set notas = 'x' where telefono = '3105550105'");
  await bandeja();
  const f = await ver("Con demo");
  const leads = await db.select().from(m.e.candidatos).where(m.o.eq(m.e.candidatos.compania, "Con demo"));
  assert.deepEqual([f.estado, f.conCamilaEn, leads.length, leads[0]?.id, leads[0]?.propietarioId], ["demo", null, 1, f.candidatoId, "u-li"]);
  assert.equal((await db.select().from(m.e.eventos).where(m.o.eq(m.e.eventos.quienId, f.candidatoId!))).length, 1);
  assert.equal(await m.cola.encolar(db, A, p, "2027-01-20"), "ya_hablo");
});

test("quien escribe primero al WhatsApp de Machea entra a Leads con su origen y su demo en la agenda", { timeout: 30_000 }, async () => {
  await filas(`insert into public.prospectos (telefono, empresa, origen, estado, notas, calificacion) values ('3105550109', 'Por WhatsApp', 'manual', 'contactado', 'Escribió al WhatsApp de Machea.', '{"canal_entrada":"whatsapp"}')`);
  await filas("update public.prospectos set estado = 'demo_agendada', contacto_nombre = 'Ana', score = 'A', puntos = 80 where telefono = '3105550109'");
  await filas("insert into public.citas (prospecto_id, tipo, inicio, canal, notas) select id, 'demo', '2027-01-05T15:00:00-05:00', 'whatsapp', 'Quiere ver la demo.' from public.prospectos where telefono = '3105550109'");
  await bandeja();
  const leads = await db.select().from(m.e.candidatos).where(m.o.eq(m.e.candidatos.compania, "Por WhatsApp"));
  assert.deepEqual(leads.map((l) => [l.origen, l.nombre, l.estado, l.valoracion]), [["whatsapp", "Ana", "calificado", "caliente"]]);
  const citas = await db.select().from(m.e.eventos).where(m.o.eq(m.e.eventos.quienId, leads[0]!.id));
  assert.deepEqual(citas.map((c) => [c.asunto, c.inicio?.toISOString()]), [["Demo – Por WhatsApp", "2027-01-05T20:00:00.000Z"]]);
});

test("no le interesa y no contactar cierran la empresa sin crear leads", { timeout: 30_000 }, async () => {
  for (const [nombre, tel, estado, analisis] of [["Sin interés", "3105550106", "no_interesado", { interes: "bajo" }], ["Bloquea", "3105550107", "no_contactar", { no_contactar: true }]] as const) {
    const p = await crear(nombre, tel, { estado: "en_secuencia", paso: 3, proximoEn: "2027-01-05", conCamilaEn: new Date() });
    await m.cola.encolar(db, A, p, "2027-01-05");
    await termina(tel, estado, analisis);
    await bandeja();
    const f = await ver(nombre);
    assert.deepEqual([f.estado, f.noContactar, f.conCamilaEn, f.candidatoId], ["no_interesa", estado === "no_contactar", null, null]);
  }
  assert.equal((await filas("select 1 from crm.bandeja_leads where error is not null")).length, 0);
});

test("mover fechas en lote cambia también la cola de Camila y se salta los días en que no se contacta", { timeout: 30_000 }, async () => {
  const a = await crear("Lote A", "3105550201", { prioridad: "A", estado: "en_secuencia", paso: 3, proximoEn: "2027-01-05", conCamilaEn: new Date() });
  const b = await crear("Lote B", "3105550202", { prioridad: "B", proximoEn: "2027-01-05" });
  const c = await crear("Lote C", "3105550203", { prioridad: "C" });
  await m.cola.encolar(db, A, a, "2027-01-05");
  // El 9 es sábado; el 10, domingo; y el 11, festivo: arranca el 12.
  assert.deepEqual(await m.lote.moverLote(db, DUENA, [c.id, b.id, a.id], { porDia: 1, desde: "2027-01-09" }), ["2027-01-12", "2027-01-13"]);
  assert.deepEqual([(await ver("Lote A")).proximoEn, (await enCola("3105550201"))!.dia, (await ver("Lote B")).proximoEn, (await ver("Lote C")).proximoEn], ["2027-01-12", "2027-01-12", "2027-01-13", null]);
});

test("programar un canal en lote saca de la cola de Camila y deja fuera a las que no tienen ese dato", { timeout: 30_000 }, async () => {
  const con = await crear("Con correo", "3105550204", { correos: ["x@lote.example"], estado: "en_secuencia", paso: 3, proximoEn: "2027-01-05", conCamilaEn: new Date() });
  const sin = await crear("Sin correo", "3105550205");
  const no = await crear("No molestar", "3105550206", { correos: ["n@lote.example"], noContactar: true });
  await m.cola.encolar(db, A, con, "2027-01-05");
  assert.equal(await m.lote.programarCanal(db, DUENA, [con.id, sin.id, no.id], { canal: "correo", quien: "u-li", porDia: 10, desde: "2027-01-06" }), 1);
  const f = await ver("Con correo");
  assert.deepEqual([f.propietarioId, f.paso, f.proximoEn, f.conCamilaEn], ["u-li", 2, "2027-01-06", null]);
  assert.notEqual((await enCola("3105550204"))!.estado, "en_cola");
  assert.deepEqual([(await ver("Sin correo")).proximoEn, (await ver("No molestar")).proximoEn], [null, null]);
});

test("la demo pedida en la web llega al lead con de qué anuncio vino", { timeout: 30_000 }, async () => {
  const origen = JSON.stringify({ pagina: "/", atribucion: { acepta_pixel: "si", utm_source: "facebook", campaign_id: "120200000000009" } });
  await filas(`select public.solicitar_demo('Marta Gil', '3105550301', 'marta@gil.example', 'Gil Vivienda', p_origen => '${origen}'::jsonb)`);
  await bandeja();
  const [c] = await db.select().from(m.e.candidatos).where(m.o.eq(m.e.candidatos.compania, "Gil Vivienda"));
  assert.deepEqual([c?.origen, c?.atribucion?.campaign_id, c?.atribucion?.acepta_pixel], ["demo_web", "120200000000009", "si"]);
});
