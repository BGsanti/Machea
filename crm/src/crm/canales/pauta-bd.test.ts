import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { FilaPauta } from "./pauta";

// Importar la pauta y cruzarla con los leads: sin duplicar al repetir, por id aunque la campaña cambie de nombre, y por empresa.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-pauta-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
process.env.AUTH_SECRET = "secreto-de-prueba-0123456789abcdef";
delete process.env.DATABASE_URL;

const A = "c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3";
const B = "d4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4";
const CAMPANA = "120210000000001";

async function cargar() {
  const [{ bd }, e, { conEmpresa }, o, datos, informe, ini, pauta, errores] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/esquema"),
    import("@/db/contexto"),
    import("drizzle-orm"),
    import("./datos"),
    import("./informe"),
    import("../servidor/inicializar"),
    import("./pauta-datos"),
    import("./pauta"),
  ]);
  return { bd, e, conEmpresa, o, datos, informe, ini, pauta, errores };
}
let m: Awaited<ReturnType<typeof cargar>>;
let meta = "";

const hace = (d: number) => new Date(Date.now() - d * 24 * 3_600_000).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const fila = (cambios: Partial<FilaPauta> = {}): FilaPauta => ({
  campana: "Nombre nuevo", conjunto: "Suba", anuncio: "Video", campanaId: CAMPANA, conjuntoId: "22", anuncioId: "33",
  desde: hace(6), hasta: hace(0), gasto: 70_000, impresiones: 7000, clics: 140, alcance: 5000, ...cambios,
});

async function lead(campana: string, extra: { interes?: string; contactado?: boolean; calificado?: boolean; id?: string | null } = {}) {
  const db = await m.bd();
  const [l] = await db.insert(m.e.candidatos).values({
    empresaId: A, apellidos: "Prueba", compania: "Particular", canalId: meta, campana, conjunto: "Suba", anuncio: "Video",
    interes: extra.interes ?? null, primerContactoEn: extra.contactado ? new Date() : null, estado: extra.calificado ? "calificado" : "nuevo",
  }).returning();
  await db.insert(m.e.toquesLead).values({
    empresaId: A, candidatoId: l!.id, canalId: meta, entrada: "formulario", motivo: "prueba", campana, conjunto: "Suba", anuncio: "Video",
    campanaExternaId: extra.id === undefined ? CAMPANA : extra.id, conjuntoExternoId: "22", anuncioExternoId: "33",
  });
}

before(async () => {
  m = await cargar();
  const db = await m.bd();
  await db.insert(m.e.empresas).values([{ id: A, nombre: "Aurora" }, { id: B, nombre: "Otra" }]);
  await db.insert(m.e.usuarios).values([
    { id: "u-a", empresaId: A, name: "Dueña", email: "a@prueba.example", rol: "admin", emailVerified: true },
    { id: "u-b", empresaId: B, name: "Otro", email: "b@prueba.example", rol: "admin", emailVerified: true },
  ]);
  await m.ini.inicializarOrganizacion("u-a", A, "Aurora");
  await m.ini.inicializarOrganizacion("u-b", B, "Otra");
  meta = (await m.datos.asegurarCanal(A, "meta_ads"))!;
});
after(() => rmSync(carpeta, { recursive: true, force: true }));

const gastosDe = async (empresaId: string) => (await m.bd()).select().from(m.e.gastosCanal).where(m.o.eq(m.e.gastosCanal.empresaId, empresaId));

test("repetir el mismo archivo reemplaza en vez de sumar", async () => {
  await m.pauta.guardarPauta(A, "u-a", [fila()]);
  const r = await m.pauta.guardarPauta(A, "u-a", [fila()]);
  assert.deepEqual([r.filas, r.reemplazadas, r.manualesEnEsasFechas], [1, 1, 0]);
  const g = await gastosDe(A);
  assert.equal(g.length, 1);
  assert.deepEqual([g[0]!.canalId, g[0]!.origen, g[0]!.valor, g[0]!.impresiones], [meta, "meta_csv", 70_000, 7000]);
});

test("un periodo que pisa a medias lo ya importado se rechaza y no cambia nada", async () => {
  await assert.rejects(m.pauta.guardarPauta(A, "u-a", [fila({ desde: hace(2), gasto: 1 })]), (e) => e instanceof m.errores.ErrorPauta && /mismo periodo/i.test(e.message));
  assert.deepEqual((await gastosDe(A)).map((g) => g.valor), [70_000]);
});

test("cruza por id aunque la campaña cambie de nombre, cuenta contactados y agrupa por proyecto", async () => {
  await lead("Nombre viejo", { interes: "Torre Norte", contactado: true, calificado: true });
  await lead("Nombre viejo", { interes: "Torre Norte" });
  // Un enlace sin ids, con el nombre actual: es la misma campaña.
  await lead("Nombre nuevo", { id: null });
  const i = await m.conEmpresa(A, () => m.informe.informeDeCanales(7));
  const campanas = i.campanas.filter((c) => c.nivel === "campana");
  assert.equal(campanas.length, 1, JSON.stringify(campanas));
  const c = campanas[0]!;
  assert.deepEqual([c.campana, c.leads, c.contactados, c.calificados, c.gasto, c.impresiones, c.clicsAnuncio, c.alcance], ["Nombre nuevo", 3, 1, 1, 70_000, 7000, 140, 5000]);
  assert.equal(i.campanas.filter((x) => x.nivel === "anuncio").length, 1);
  assert.deepEqual([i.total.gasto, i.total.gastoImpresiones, i.total.impresiones, i.total.contactados], [70_000, 70_000, 7000, 1]);
  assert.deepEqual(i.porProyecto.map((p) => [p.proyecto, p.leads, p.contactados]), [["Torre Norte", 2, 1]]);
});

test("el costo por proyecto reparte la inversión según los interesados que trajo cada campaña", async () => {
  await lead("Nombre nuevo", { interes: "Parque Sur", calificado: true });
  // Llegó sin canal pagado: cuenta como interesado, pero no abarata ni encarece lo pagado.
  await (await m.bd()).insert(m.e.candidatos).values({ empresaId: A, apellidos: "Gratis", compania: "Particular", interes: "Torre Norte" });
  const i = await m.conEmpresa(A, () => m.informe.informeDeCanales(7));
  assert.deepEqual(
    i.porProyecto.map((p) => [p.proyecto, p.leads, p.gasto, p.leadsPagados, p.calificadosPagados]),
    // 70.000 entre los 4 leads de la campaña: 2 de Torre Norte, 1 de Parque Sur y 1 que no dijo cuál.
    [["Torre Norte", 3, 35_000, 2, 1], ["Parque Sur", 1, 17_500, 1, 1]],
  );
});

test("con dos filas no se inventa el alcance, y lo anotado a mano no cambia el costo por mil", async () => {
  await m.pauta.guardarPauta(A, "u-a", [fila({ desde: hace(1), hasta: hace(1), gasto: 10_000, impresiones: 1000, clics: 10 }), fila({ desde: hace(0), gasto: 60_000, impresiones: 6000, clics: 130 }), fila({ desde: hace(6), hasta: hace(2), gasto: 0, impresiones: 0, clics: 0 })]);
  await (await m.bd()).insert(m.e.gastosCanal).values({ empresaId: A, canalId: meta, campana: null, desde: hace(6), hasta: hace(0), valor: 30_000 });
  const i = await m.conEmpresa(A, () => m.informe.informeDeCanales(7));
  const c = i.campanas.find((x) => x.nivel === "campana")!;
  assert.equal(c.alcance, null);
  assert.equal(c.impresiones, 7000);
  assert.equal(i.total.gasto, 100_000);
  assert.equal(i.total.gastoImpresiones, 70_000);
  assert.equal((await m.pauta.guardarPauta(A, "u-a", [fila()])).manualesEnEsasFechas, 1);
});

test("otra empresa no ve ni reemplaza la pauta", async () => {
  const antes = (await gastosDe(A)).length;
  await m.pauta.guardarPauta(B, "u-b", [fila({ gasto: 5 })]);
  assert.equal((await gastosDe(A)).length, antes);
  const i = await m.conEmpresa(B, () => m.informe.informeDeCanales(7));
  assert.deepEqual([i.total.gasto, i.total.leads, i.porProyecto.length], [5, 0, 0]);
});
