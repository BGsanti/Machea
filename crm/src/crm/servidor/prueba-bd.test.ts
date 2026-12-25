import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

// Una base de datos propia (PGlite en una carpeta temporal): la prueba no toca los datos de desarrollo.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-prueba-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
delete process.env.DATABASE_URL;

const CON_PRUEBA = "33333333-3333-4333-8333-333333333333";
const VENCIDA = "44444444-4444-4444-8444-444444444444";
const SIN_PRUEBA = "55555555-5555-4555-8555-555555555555";
const NUEVA = "66666666-6666-4666-8666-666666666666";
type U = import("@/db/contexto").Usuario;
const usuario = (id: string, empresaId: string): U => ({ id, nombre: id, email: `${id}@prueba.example`, rol: "admin", empresaId });

type Modulos = {
  bd: typeof import("@/db/cliente").bd;
  esquema: typeof import("@/db/esquema");
  repo: typeof import("./repositorio");
  prueba: typeof import("./prueba");
  conEmpresa: typeof import("@/db/contexto").conEmpresa;
};
let m: Modulos;

before(async () => {
  const [{ bd }, esquema, repo, prueba, { conEmpresa }, { inicializarOrganizacion }] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/esquema"),
    import("./repositorio"),
    import("./prueba"),
    import("@/db/contexto"),
    import("./inicializar"),
  ]);
  m = { bd, esquema, repo, prueba, conEmpresa };
  const db = await bd();
  const ayer = new Date(Date.now() - 86_400_000);
  await db.insert(esquema.empresas).values([
    { id: CON_PRUEBA, nombre: "Piloto A", pruebaLeadsMax: 3, pruebaVenceEn: new Date(Date.now() + 10 * 86_400_000) },
    { id: VENCIDA, nombre: "Piloto B", pruebaLeadsMax: 30, pruebaVenceEn: ayer },
    { id: SIN_PRUEBA, nombre: "Cliente de pago" },
    { id: NUEVA, nombre: "Piloto nuevo" },
  ]);
  for (const e of [CON_PRUEBA, VENCIDA, SIN_PRUEBA, NUEVA]) {
    const u = usuario(`u-${e.slice(0, 2)}`, e);
    await db.insert(esquema.usuarios).values({ id: u.id, empresaId: e, name: u.nombre, email: u.email, rol: u.rol, emailVerified: true });
    await inicializarOrganizacion(u.id, e, "Empresa de prueba");
  }
});

after(() => rmSync(carpeta, { recursive: true, force: true }));

let n = 0;
const crearLead = (empresaId: string) => {
  n++;
  const u = usuario(`u-${empresaId.slice(0, 2)}`, empresaId);
  return m.conEmpresa(empresaId, () => m.repo.crear("candidatos", { apellidos: `Lead${n}`, compania: "Prueba", telefono: `+57300000${String(n).padStart(4, "0")}` }, u.id), u);
};

test("la prueba admite hasta su tope de leads y el siguiente se rechaza con un mensaje claro", async () => {
  for (let i = 0; i < 3; i++) await crearLead(CON_PRUEBA);
  await assert.rejects(
    () => crearLead(CON_PRUEBA),
    (e: unknown) => m.prueba.esErrorPrueba(e) && /3 leads/.test((e as Error).message) && (e as import("./prueba").ErrorPrueba).estado.motivoCierre === "leads",
  );
  const estado = await m.prueba.estadoDePrueba(CON_PRUEBA);
  assert.equal(estado.leadsUsados, 3);
  assert.equal(estado.motivoCierre, "leads");
});

test("lo traído de otro CRM entra con la prueba llena y no gasta su tope; con la prueba vencida no entra", async () => {
  const migrado = (empresaId: string, telefono: string) => {
    const u = usuario(`u-${empresaId.slice(0, 2)}`, empresaId);
    return m.conEmpresa(empresaId, () => m.repo.crear("candidatos", { apellidos: "Viejo", compania: "Prueba", telefono, migradoDe: "wasi" }, u.id), u);
  };
  await migrado(CON_PRUEBA, "+573110000001");
  await migrado(CON_PRUEBA, "+573110000002");
  assert.equal((await m.prueba.estadoDePrueba(CON_PRUEBA)).leadsUsados, 3);
  await assert.rejects(() => migrado(VENCIDA, "+573110000003"), (e: unknown) => m.prueba.esErrorPrueba(e));
  await assert.rejects(() => crearLead(CON_PRUEBA), (e: unknown) => m.prueba.esErrorPrueba(e));
});

test("una prueba vencida no admite leads aunque no haya llegado al tope", async () => {
  await assert.rejects(() => crearLead(VENCIDA), (e: unknown) => m.prueba.esErrorPrueba(e) && /25 días/.test((e as Error).message));
  assert.equal((await m.prueba.estadoDePrueba(VENCIDA)).leadsUsados, 0);
});

test("una empresa sin prueba no tiene tope", async () => {
  for (let i = 0; i < 5; i++) await crearLead(SIN_PRUEBA);
  const estado = await m.prueba.estadoDePrueba(SIN_PRUEBA);
  assert.equal(estado.enPrueba, false);
  assert.equal(estado.motivoCierre, null);
});

test("el tope solo cuenta leads: otros registros no se topan", async () => {
  const u = usuario(`u-${CON_PRUEBA.slice(0, 2)}`, CON_PRUEBA);
  await m.conEmpresa(CON_PRUEBA, () => m.repo.crear("tareas", { asunto: "Tarea aunque la prueba esté llena", tipo: "llamada", prioridad: "alta" }, u.id), u);
});

test("iniciarPrueba deja 30 leads y 25 días a la empresa nueva", async () => {
  const antes = Date.now();
  await m.prueba.iniciarPrueba(NUEVA);
  const estado = await m.prueba.estadoDePrueba(NUEVA);
  assert.equal(estado.leadsMax, 30);
  assert.equal(estado.diasRestantes, 25);
  assert.ok(estado.venceEn && estado.venceEn.getTime() - antes >= 25 * 86_400_000 - 5_000);
  for (let i = 0; i < 30; i++) await crearLead(NUEVA);
  await assert.rejects(() => crearLead(NUEVA), m.prueba.esErrorPrueba);
});
