import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

// Prospección con base de datos: que un asesor solo vea lo suyo, que otra empresa no vea nada y que los permisos se cumplan.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-prospeccion-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
process.env.AUTH_SECRET = "secreto-de-prueba-0123456789abcdef";
delete process.env.DATABASE_URL;

const A = "a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1";
const B = "b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2";
const DUENA = { id: "u-a", nombre: "Dueña", email: "a@prueba.example", rol: "admin" as const, empresaId: A };
const ASESOR = { id: "u-as", nombre: "Asesor", email: "as@prueba.example", rol: "asesor" as const, empresaId: A };
const OTRO = { id: "u-b", nombre: "Otro", email: "b@prueba.example", rol: "admin" as const, empresaId: B };

async function cargar() {
  const [{ bd }, e, ini, datos, o, reg, { conEmpresa }] = await Promise.all([import("@/db/cliente"), import("@/db/esquema"), import("../servidor/inicializar"), import("./datos"), import("drizzle-orm"), import("./registro"), import("@/db/contexto")]);
  return { bd, e, ini, datos, o, reg, conEmpresa };
}
let m: Awaited<ReturnType<typeof cargar>>;

before(async () => {
  m = await cargar();
  const db = await m.bd();
  await db.insert(m.e.empresas).values([{ id: A, nombre: "Machea" }, { id: B, nombre: "Otra" }]);
  await db.insert(m.e.usuarios).values([
    { id: "u-a", empresaId: A, name: "Dueña", email: "a@prueba.example", rol: "admin", emailVerified: true },
    { id: "u-as", empresaId: A, name: "Asesor", email: "as@prueba.example", rol: "asesor", emailVerified: true },
    { id: "u-b", empresaId: B, name: "Otro", email: "b@prueba.example", rol: "admin", emailVerified: true },
  ]);
  await m.ini.inicializarOrganizacion("u-a", A, "Machea");
  const filas = await db
    .insert(m.e.prospectos)
    .values([
      { empresaId: A, nombre: "Uno", clave: "uno", telefonos: ["3115550147"], propietarioId: "u-as" },
      { empresaId: A, nombre: "Dos", clave: "dos", correos: ["info@dos.example"] },
      { empresaId: B, nombre: "Uno", clave: "uno" },
    ])
    .returning({ id: m.e.prospectos.id });
  await db.insert(m.e.prospectoPersonas).values({ empresaId: A, prospectoId: filas[0]!.id, nombre: "Ana Ruiz", correo: "ana@uno.example" });
  await db.insert(m.e.prospectoContactos).values([
    { empresaId: A, prospectoId: filas[0]!.id, usuarioId: "u-as", canal: "linkedin", resultado: "enviado" },
    { empresaId: A, prospectoId: filas[0]!.id, usuarioId: "u-as", canal: "linkedin", resultado: "respondio" },
    { empresaId: A, prospectoId: filas[1]!.id, usuarioId: "u-a", canal: "correo", resultado: "enviado" },
  ]);
  await db.insert(m.e.candidatos).values({ empresaId: A, apellidos: "Contacto", compania: "Uno", telefono: "+57 311 555 0147", noContactar: true });
});
after(() => rmSync(carpeta, { recursive: true, force: true }));

test("cada quien ve lo suyo: el asesor lo asignado, la dueña todo, otra empresa nada de esta", async () => {
  assert.deepEqual((await m.datos.listarProspectos(DUENA)).map((p) => p.nombre).sort(), ["Dos", "Uno"]);
  assert.deepEqual((await m.datos.listarProspectos(ASESOR)).map((p) => p.nombre), ["Uno"]);
  const deB = await m.datos.listarProspectos(OTRO);
  assert.deepEqual([deB.length, deB[0]?.personas.length, deB[0]?.canales.length], [1, 0, 0]);
});

test("si en Leads pidieron no ser contactados, aquí también queda bloqueada", async () => {
  const uno = (await m.datos.listarProspectos(DUENA)).find((p) => p.nombre === "Uno")!;
  assert.equal(uno.noContactar, true);
  assert.equal(uno.lead?.nombre, "Contacto");
});

test("el historial de una empresa no se ve desde otra cuenta ni por un asesor que no la tiene", async () => {
  const lista = await m.datos.listarProspectos(DUENA);
  const [uno, dos] = [lista.find((p) => p.nombre === "Uno")!, lista.find((p) => p.nombre === "Dos")!];
  assert.equal((await m.datos.historialDe(DUENA, uno.id)).length, 2);
  assert.equal((await m.datos.historialDe(OTRO, uno.id)).length, 0);
  assert.equal((await m.datos.historialDe(ASESOR, dos.id)).length, 0);
});

test("los resultados cuentan empresas, no mensajes", async () => {
  const r = await m.datos.resultadosDe(DUENA);
  assert.deepEqual(r.map((f) => [f.canal, f.contactadas, f.respondieron, f.demos]), [["correo", 1, 0, 0], ["linkedin", 1, 1, 0]]);
  assert.equal((await m.datos.resultadosDe(ASESOR)).length, 1);
});

test("los medios salen de la empresa o de sus personas, y Camila bloquea la llamada", async () => {
  const db = await m.bd();
  const filas = await db.select().from(m.e.prospectos).where(m.o.eq(m.e.prospectos.empresaId, A));
  const uno = filas.find((f) => f.nombre === "Uno")!;
  assert.deepEqual((await m.datos.mediosDe(db, filas)).get(uno.id), { correo: true, llamada: true });
  assert.deepEqual((await m.datos.mediosDe(db, [{ ...uno, conCamilaEn: new Date() }])).get(uno.id), { correo: true, llamada: false });
});

test("anotar un contacto mueve la secuencia, se puede deshacer y otra cuenta no puede tocarla", { timeout: 20_000 }, async () => {
  const db = await m.bd();
  const dos = async () => (await m.datos.listarProspectos(DUENA)).find((p) => p.nombre === "Dos")!;
  const { id } = await dos();
  const enviado = { canal: "linkedin", resultado: "enviado", nota: null } as const;
  assert.equal((await m.reg.anotarContacto(db, OTRO, id, enviado)).ok, false);
  assert.equal((await m.reg.anotarContacto(db, ASESOR, id, enviado)).ok, false);
  assert.equal((await m.reg.anotarContacto(db, DUENA, id, enviado)).ok, true);
  assert.deepEqual([(await dos()).estado, (await dos()).paso, (await dos()).propietarioId], ["en_secuencia", 1, "u-a"]);
  assert.equal((await m.reg.deshacerUltimo(db, DUENA, id)).ok, true);
  assert.deepEqual([(await dos()).estado, (await dos()).paso], ["sin_empezar", 0]);
});

test("«no contactar» también bloquea el lead, y deshacer lo libera", { timeout: 20_000 }, async () => {
  const db = await m.bd();
  const [tres] = await db.insert(m.e.prospectos).values({ empresaId: A, nombre: "Tres", clave: "tres", telefonos: ["3105550199"] }).returning({ id: m.e.prospectos.id });
  const [lead] = await db.insert(m.e.candidatos).values({ empresaId: A, apellidos: "Tres", compania: "Tres", telefono: "310 555 0199" }).returning({ id: m.e.candidatos.id });
  const bloqueado = async () => (await db.select({ n: m.e.candidatos.noContactar }).from(m.e.candidatos).where(m.o.eq(m.e.candidatos.id, lead!.id)))[0]!.n;
  await m.reg.anotarContacto(db, DUENA, tres!.id, { canal: "llamada", resultado: "no_contactar", nota: null });
  assert.equal(await bloqueado(), true);
  assert.equal((await m.reg.anotarContacto(db, DUENA, tres!.id, { canal: "correo", resultado: "enviado", nota: null })).ok, false);
  await m.reg.deshacerUltimo(db, DUENA, tres!.id);
  assert.equal(await bloqueado(), false);
});

test("la demo crea un solo lead y la cita de 25 minutos", { timeout: 20_000 }, async () => {
  const db = await m.bd();
  const [p] = await db.insert(m.e.prospectos).values({ empresaId: A, nombre: "Cuatro", clave: "cuatro", correos: ["info@cuatro.example"] }).returning({ id: m.e.prospectos.id });
  const inicio = new Date("2027-01-05T15:00:00Z");
  await m.conEmpresa(A, () => m.reg.pasarALead(db, DUENA, p!.id, inicio, null), DUENA);
  await m.conEmpresa(A, () => m.reg.pasarALead(db, DUENA, p!.id, inicio, null), DUENA);
  const leads = await db.select().from(m.e.candidatos).where(m.o.eq(m.e.candidatos.compania, "Cuatro"));
  assert.equal(leads.length, 1);
  const citas = await db.select().from(m.e.eventos).where(m.o.eq(m.e.eventos.quienId, leads[0]!.id));
  assert.equal(citas[0]!.fin.getTime() - citas[0]!.inicio.getTime(), 25 * 60_000);
});
