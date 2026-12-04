import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

// Qué lead tiene cada cita del calendario. Una base propia en una carpeta temporal, con dos empresas: la segunda
// existe para comprobar que una cita nunca muestra el nombre de un lead de otra empresa.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-citas-leads-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
delete process.env.DATABASE_URL;

type Modulos = {
  conEmpresa: typeof import("@/db/contexto").conEmpresa;
  repo: typeof import("./repositorio");
  citas: typeof import("./citas-de-leads");
};
let m: Modulos;

const EMPRESA_1 = "11111111-1111-4111-8111-111111111111";
const EMPRESA_2 = "22222222-2222-4222-8222-222222222222";
type U = import("@/db/contexto").Usuario;
const usuario = (n: string, rol: string, empresaId = EMPRESA_1): U => ({ id: `u-${n}`, nombre: n, email: `${n}@prueba.example`, rol, empresaId });
const dueno = usuario("dueno", "admin");
const otra = usuario("otra", "admin", EMPRESA_2);

let laura: string; // lead de la empresa 1
let marco: string; // contacto (lead ya convertido) de la empresa 1
let intruso: string; // lead de la empresa 2

before(async () => {
  const [{ bd }, { conEmpresa }, esquema, repo, citas, { inicializarOrganizacion }] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/contexto"),
    import("@/db/esquema"),
    import("./repositorio"),
    import("./citas-de-leads"),
    import("./inicializar"),
  ]);
  m = { conEmpresa, repo, citas };
  const db = await bd();
  await db.insert(esquema.empresas).values([
    { id: EMPRESA_1, nombre: "Constructora Aurora" },
    { id: EMPRESA_2, nombre: "Inmobiliaria Otra" },
  ]);
  for (const u of [dueno, otra]) {
    await db.insert(esquema.usuarios).values({ id: u.id, empresaId: u.empresaId, name: u.nombre, email: u.email, rol: u.rol, emailVerified: true });
  }
  await inicializarOrganizacion(dueno.id, EMPRESA_1, "Constructora Aurora");
  await inicializarOrganizacion(otra.id, EMPRESA_2, "Inmobiliaria Otra");
  laura = await conEmpresa(EMPRESA_1, () => repo.crear("candidatos", { nombre: "Laura", apellidos: "Gómez", compania: "Gómez", estado: "nuevo", propietarioId: dueno.id }, dueno.id), dueno);
  marco = await conEmpresa(EMPRESA_1, () => repo.crear("contactos", { nombre: "Marco", apellidos: "Rivas", propietarioId: dueno.id }, dueno.id), dueno);
  intruso = await conEmpresa(EMPRESA_2, () => repo.crear("candidatos", { nombre: "Intruso", apellidos: "Ajeno", compania: "Ajeno", estado: "nuevo", propietarioId: otra.id }, otra.id), otra);
});

after(() => rmSync(carpeta, { recursive: true, force: true }));

const cita = (id: string, quienObjeto: string | null, quienId: string | null) => ({ id, quienObjeto, quienId });
const resolver = (citas: ReturnType<typeof cita>[]) => m.conEmpresa(EMPRESA_1, () => m.citas.leadsDeCitas(citas), dueno);

test("cada cita trae el nombre de su lead y el enlace a su ficha", async () => {
  const r = await resolver([cita("c1", "candidatos", laura)]);
  const lead = r.get("c1");
  assert.ok(lead, "la cita de Laura no resolvió su lead");
  assert.ok(lead.nombre.includes("Laura") && lead.nombre.includes("Gómez"), lead.nombre);
  assert.equal(lead.href, `/ventas/o/candidatos/${laura}`);
});

test("un lead ya convertido en contacto también aparece", async () => {
  const lead = (await resolver([cita("c2", "contactos", marco)])).get("c2");
  assert.ok(lead && lead.nombre.includes("Marco"), lead?.nombre ?? "el contacto no resolvió");
  assert.ok(lead.href.endsWith(`/${marco}`), lead.href);
});

test("una cita sin lead (una reunión interna) no inventa uno", async () => {
  const r = await resolver([cita("c3", null, null), cita("c4", "candidatos", null)]);
  assert.equal(r.size, 0);
});

test("nunca muestra el lead de otra empresa, aunque el id venga en la cita", async () => {
  const r = await resolver([cita("c5", "candidatos", intruso)]);
  assert.equal(r.has("c5"), false, "se coló un lead de otra empresa");
});

test("solo mira leads y contactos: cualquier otro tipo de registro se ignora", async () => {
  const r = await resolver([cita("c6", "cuentas", laura), cita("c7", "oportunidades", laura)]);
  assert.equal(r.size, 0);
});

test("varias citas del mismo lead y de leads distintos se resuelven juntas", async () => {
  const r = await resolver([cita("a", "candidatos", laura), cita("b", "candidatos", laura), cita("c", "contactos", marco), cita("d", null, null)]);
  assert.deepEqual([...r.keys()].sort(), ["a", "b", "c"]);
  assert.equal(r.get("a")?.nombre, r.get("b")?.nombre);
});

test("sin citas no hay nada que resolver", async () => {
  assert.equal((await resolver([])).size, 0);
});

test("una cita privada de otra persona sale como «Ocupado»: tampoco se dice de qué lead es", () => {
  const { citaOculta } = m.citas;
  assert.equal(citaOculta({ privado: true, propietarioId: "u-otra-persona" }, dueno.id), true);
  assert.equal(citaOculta({ privado: true, propietarioId: dueno.id }, dueno.id), false, "la propia sí se ve completa");
  assert.equal(citaOculta({ privado: false, propietarioId: "u-otra-persona" }, dueno.id), false, "una pública de otra persona sí se ve");
  assert.equal(citaOculta({ privado: true, propietarioId: null }, dueno.id), true, "una privada sin dueño no es de nadie que mira");
});
