import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import sharp from "sharp";

// Borrar proyectos del catálogo: uno o todos, con sus fotos, y solo los de la empresa que lo pide.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-borrar-"));
process.env.CRM_PGLITE_DIR = path.join(carpeta, "bd");
process.env.CRM_ARCHIVOS_DIR = path.join(carpeta, "archivos");
process.env.AUTH_MODO = "local";
delete process.env.DATABASE_URL;
delete process.env.SUPABASE_URL;

type Modulos = {
  bd: typeof import("@/db/cliente").bd;
  esquema: typeof import("@/db/esquema");
  fotos: typeof import("./fotos");
  guardar: typeof import("./guardar");
  borrar: typeof import("./borrar");
};
let m: Modulos;
const EMPRESA_1 = "11111111-1111-4111-8111-111111111111";
const EMPRESA_2 = "22222222-2222-4222-8222-222222222222";

const fila = (nombre: string) => ({
  proyecto: { nombre, ciudad: "Bogotá", localidad: "Suba", barrio: null, direccion: null, precioDesde: 1, tipoVivienda: "vis", habitaciones: [], banos: null, areaDesde: null, amenidades: [], operacion: "venta" as const, descripcion: null, sitioWeb: null },
  fueraDelMatch: null as string | null,
});
const imagen = async () => new Uint8Array(await sharp({ create: { width: 200, height: 100, channels: 3, background: "#c0392b" } }).jpeg().toBuffer());

async function proyectosDe(empresaId: string) {
  const { eq } = await import("drizzle-orm");
  return (await m.bd()).select().from(m.esquema.proyectos).where(eq(m.esquema.proyectos.empresaId, empresaId));
}

before(async () => {
  const [{ bd }, esquema, fotos, guardar, borrar] = await Promise.all([import("@/db/cliente"), import("@/db/esquema"), import("./fotos"), import("./guardar"), import("./borrar")]);
  m = { bd, esquema, fotos, guardar, borrar };
  await (await bd()).insert(esquema.empresas).values([{ id: EMPRESA_1, nombre: "Aurora" }, { id: EMPRESA_2, nombre: "Otra" }]);
});

after(() => rmSync(carpeta, { recursive: true, force: true }));

test("borrar un proyecto lo quita con sus fotos; los demás y los de otra empresa quedan", async () => {
  await m.guardar.guardarCatalogo(EMPRESA_1, null, [fila("Suba Park"), fila("Torre Norte")]);
  await m.guardar.guardarCatalogo(EMPRESA_2, null, [fila("Ajeno")]);
  const propios = await proyectosDe(EMPRESA_1);
  const suba = propios.find((p) => p.nombre === "Suba Park")!;
  const torre = propios.find((p) => p.nombre === "Torre Norte")!;
  const [ajeno] = await proyectosDe(EMPRESA_2);
  const foto = await m.fotos.agregarFoto(EMPRESA_1, suba.id, await imagen());

  assert.equal(await m.borrar.borrarProyecto(EMPRESA_2, suba.id), false, "otra empresa no puede borrarlo");
  assert.equal((await proyectosDe(EMPRESA_1)).length, 2);

  assert.equal(await m.borrar.borrarProyecto(EMPRESA_1, suba.id), true);
  assert.deepEqual((await proyectosDe(EMPRESA_1)).map((p) => p.id), [torre.id]);
  assert.equal(await m.fotos.fotoParaServir(foto.id, null), null, "su foto también desapareció");
  assert.equal((await proyectosDe(EMPRESA_2))[0]!.id, ajeno!.id);
  assert.equal(await m.borrar.borrarProyecto(EMPRESA_1, suba.id), false, "ya no existe");
});

test("borrar todos deja el catálogo en cero, sin tocar a la otra empresa, y se puede volver a cargar", async () => {
  const foto = await m.fotos.agregarFoto(EMPRESA_1, (await proyectosDe(EMPRESA_1))[0]!.id, await imagen());
  assert.equal(await m.borrar.borrarTodosLosProyectos(EMPRESA_1), 1);
  assert.equal((await proyectosDe(EMPRESA_1)).length, 0);
  assert.equal(await m.fotos.fotoParaServir(foto.id, null), null);
  assert.equal((await proyectosDe(EMPRESA_2)).length, 1, "la otra empresa conserva el suyo");
  assert.equal(await m.borrar.borrarTodosLosProyectos(EMPRESA_1), 0);

  // Volver a cargar el mismo nombre funciona: el borrado fue de verdad, no un «inactivo».
  await m.guardar.guardarCatalogo(EMPRESA_1, null, [fila("Suba Park")]);
  const [nuevo] = await proyectosDe(EMPRESA_1);
  assert.ok(nuevo && nuevo.activo && nuevo.slug);
});
