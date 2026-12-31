import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

// Los botones nuevos (documentos, automatizaciones y pauta) usados por la empresa B contra cosas de la empresa A: nada de
// A puede cambiar y nada de B puede quedar apuntando a A.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-aislamiento-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
process.env.AUTH_SECRET = "secreto-de-prueba-0123456789abcdef";
delete process.env.DATABASE_URL;

const A = "d4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4";
const B = "e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5";
const DE_A = { id: "u-a", nombre: "Duena A", email: "a@prueba.example", rol: "admin" as const, empresaId: A };
const DE_B = { id: "u-b", nombre: "Duena B", email: "b@prueba.example", rol: "admin" as const, empresaId: B };

const CAMPANA = "120210000000001";
const CSV = [
  "Nombre de la campaña,Nombre del anuncio,Identificador de la campaña,Importe gastado (COP),Impresiones,Clics en el enlace,Día",
  `Lanzamiento,Video,${CAMPANA},80000,9000,150,2027-01-04`,
].join("\n");

async function cargar() {
  const [{ bd }, e, repo, automatizaciones, canales, { conEmpresa }, drizzle, { inicializarOrganizacion }] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/esquema"),
    import("../servidor/repositorio"),
    import("./acciones"),
    import("../canales/acciones"),
    import("@/db/contexto"),
    import("drizzle-orm"),
    import("../servidor/inicializar"),
  ]);
  return { bd, e, repo, automatizaciones, canales, conEmpresa, drizzle, inicializarOrganizacion };
}
let m: Awaited<ReturnType<typeof cargar>>;
let leadDeA = "";
let gastoDeA = "";
let ventaDeA = "";

const comoA = <T,>(f: () => Promise<T>) => m.conEmpresa(A, f, DE_A);
const comoB = <T,>(f: () => Promise<T>) => m.conEmpresa(B, f, DE_B);

function formulario(datos: Record<string, string | File>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.append(k, v);
  return f;
}
const archivo = () => new File([CSV], "ads.csv", { type: "text/csv" });

/** Todas las filas de una empresa, en todas las tablas que tienen empresaId. */
async function filasDe(empresaId: string): Promise<string[]> {
  const db = await m.bd();
  const { getTableColumns, is, eq } = m.drizzle;
  const { PgTable, getTableConfig } = await import("drizzle-orm/pg-core");
  const salida: string[] = [];
  for (const tabla of Object.values(m.e) as unknown[]) {
    if (!is(tabla, PgTable)) continue;
    const columnas = getTableColumns(tabla);
    if (!columnas.empresaId) continue;
    const filas = await db.select().from(tabla).where(eq(columnas.empresaId, empresaId));
    for (const fila of filas) salida.push(`${getTableConfig(tabla).name} ${JSON.stringify(fila)}`);
  }
  return salida.sort();
}

before(async () => {
  m = await cargar();
  const db = await m.bd();
  await db.insert(m.e.empresas).values([{ id: A, nombre: "Aurora" }, { id: B, nombre: "Boreal" }]);
  for (const u of [DE_A, DE_B]) {
    await db.insert(m.e.usuarios).values({ id: u.id, empresaId: u.empresaId, name: u.nombre, email: u.email, rol: "admin", emailVerified: true });
    await m.inicializarOrganizacion(u.id, u.empresaId, u.empresaId === A ? "Aurora" : "Boreal");
  }
  leadDeA = await comoA(() => m.repo.crear("candidatos", { nombre: "Secreta", apellidos: "De A", compania: "x", telefono: "3001112233", propietarioId: DE_A.id }, DE_A.id));
  ventaDeA = await comoA(() => m.repo.crear("oportunidades", { nombre: "Venta de A", fechaCierre: "2027-03-01", etapa: "negociacion", categoriaPrevision: "pipeline", propietarioId: DE_A.id }, DE_A.id));
  // Las acciones devuelven ok:false fuera de Next (no hay página que refrescar), pero el cambio queda en la base.
  await comoA(() => m.canales.importarPauta(formulario({ archivo: archivo() })));
  await comoA(() => m.canales.guardarComision(formulario({ comision: "3" })));
  await comoA(() => m.automatizaciones.guardarDocumentos(leadDeA, { tipo: "empleado", estados: { cedula: "recibido" } }));
  const [g] = await db.select().from(m.e.gastosCanal).where(m.drizzle.eq(m.e.gastosCanal.empresaId, A));
  gastoDeA = g!.id;
});

after(() => rmSync(carpeta, { recursive: true, force: true }));

test("control: la empresa dueña sí pudo guardar lo suyo", async () => {
  const filas = (await filasDe(A)).join("\n");
  assert.match(filas, /"cedula":"recibido"/);
  assert.match(filas, /"comisionVentas":3/);
  assert.ok(gastoDeA);
});

test("otra empresa no puede tocar documentos, pauta, ventas ni automatizaciones ajenas", async () => {
  const antes = await filasDe(A);

  const documentos = await comoB(() => m.automatizaciones.guardarDocumentos(leadDeA, { tipo: "independiente", estados: { rut: "recibido" } }));
  assert.deepEqual(documentos, { ok: false, mensaje: "No encontramos ese lead." });
  await comoB(() => m.canales.borrarGasto(gastoDeA));
  await comoB(() => m.canales.importarPauta(formulario({ archivo: archivo() })));
  await comoB(() => m.canales.borrarPautaImportada());
  await comoB(() => m.canales.guardarComision(formulario({ comision: "50" })));
  await comoB(() => m.automatizaciones.guardarAutomatizaciones(formulario({ referidos: "on", referidosDias: "1" })));
  await comoB(() => m.automatizaciones.probarAutomatizaciones());
  await comoB(() => m.repo.actualizar("oportunidades", ventaDeA, { etapa: "cerrada_ganada" }, DE_B.id)).catch(() => undefined);

  assert.deepEqual(await filasDe(A), antes);
});

test("nada de la empresa B queda apuntando a datos de la empresa A", async () => {
  const filas = (await filasDe(B)).join("\n");
  assert.match(filas, /"comisionVentas":50/, "control: la sesión de B sí funciona en lo suyo");
  for (const ajeno of [leadDeA, ventaDeA, gastoDeA, A, "Secreta"]) assert.ok(!filas.includes(ajeno), `B guarda ${ajeno}`);
});
