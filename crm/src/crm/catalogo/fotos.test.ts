import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import sharp from "sharp";

// Fotos de proyectos y logo de la empresa. Base y carpeta de archivos propias; dos empresas para probar que nada cruza.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-fotos-"));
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
};
let m: Modulos;

const EMPRESA_1 = "11111111-1111-4111-8111-111111111111";
const EMPRESA_2 = "22222222-2222-4222-8222-222222222222";
let proyecto1 = "";
let proyecto2 = "";

const imagen = async (ancho = 800, alto = 600) => new Uint8Array(await sharp({ create: { width: ancho, height: alto, channels: 3, background: "#c0392b" } }).jpeg().toBuffer());

before(async () => {
  const [{ bd }, esquema, fotos, guardar] = await Promise.all([import("@/db/cliente"), import("@/db/esquema"), import("./fotos"), import("./guardar")]);
  m = { bd, esquema, fotos, guardar };
  const db = await bd();
  await db.insert(esquema.empresas).values([
    { id: EMPRESA_1, nombre: "Aurora" },
    { id: EMPRESA_2, nombre: "Otra" },
  ]);
  const p = (nombre: string) => ({ proyecto: { nombre, ciudad: "Bogotá", localidad: "Suba", barrio: null, direccion: null, precioDesde: 1, tipoVivienda: "vis", habitaciones: [], banos: null, areaDesde: null, amenidades: [], operacion: "venta" as const, descripcion: null, sitioWeb: null }, fueraDelMatch: null });
  await guardar.guardarCatalogo(EMPRESA_1, null, [p("Suba Park")]);
  await guardar.guardarCatalogo(EMPRESA_2, null, [p("Ajeno")]);
  const { eq } = await import("drizzle-orm");
  proyecto1 = (await db.select().from(esquema.proyectos).where(eq(esquema.proyectos.empresaId, EMPRESA_1)))[0]!.id;
  proyecto2 = (await db.select().from(esquema.proyectos).where(eq(esquema.proyectos.empresaId, EMPRESA_2)))[0]!.id;
});

after(() => rmSync(carpeta, { recursive: true, force: true }));

test("subir fotos: se procesan, se guardan en orden y la primera es la portada", async () => {
  const a = await m.fotos.agregarFoto(EMPRESA_1, proyecto1, await imagen(3000, 2000));
  const b = await m.fotos.agregarFoto(EMPRESA_1, proyecto1, await imagen());
  const lista = await m.fotos.fotosDe(EMPRESA_1, proyecto1);
  assert.deepEqual(lista.map((f) => f.id), [a.id, b.id]);
  assert.equal(lista[0]!.ancho, 1600, "se achica a 1600 px");
  assert.equal(lista[0]!.tipo, "image/webp");
  const servida = await m.fotos.fotoParaServir(a.id, null);
  assert.ok(servida && servida.datos.byteLength === lista[0]!.bytes);
});

test("hacer portada sube la foto al primer lugar", async () => {
  const [a, b] = await m.fotos.fotosDe(EMPRESA_1, proyecto1);
  await m.fotos.hacerPortada(EMPRESA_1, b!.id);
  assert.deepEqual((await m.fotos.fotosDe(EMPRESA_1, proyecto1)).map((f) => f.id), [b!.id, a!.id]);
});

test("otra empresa no puede subir, borrar ni reordenar fotos ajenas", async () => {
  await assert.rejects(m.fotos.agregarFoto(EMPRESA_2, proyecto1, await imagen()), /no existe/);
  const [foto] = await m.fotos.fotosDe(EMPRESA_1, proyecto1);
  assert.equal(await m.fotos.borrarFoto(EMPRESA_2, foto!.id), false);
  await m.fotos.hacerPortada(EMPRESA_2, foto!.id);
  assert.equal((await m.fotos.fotosDe(EMPRESA_1, proyecto1)).length, 2, "siguen las dos");
  assert.deepEqual(await m.fotos.fotosDe(EMPRESA_2, proyecto1), [], "tampoco las lista");
});

test("un proyecto inactivo no muestra sus fotos al público, solo a su empresa", async () => {
  const [foto] = await m.fotos.fotosDe(EMPRESA_1, proyecto1);
  await m.guardar.guardarCatalogo(EMPRESA_1, null, []); // ya no viene: queda inactivo
  assert.equal(await m.fotos.fotoParaServir(foto!.id, null), null);
  assert.equal(await m.fotos.fotoParaServir(foto!.id, EMPRESA_2), null);
  assert.ok(await m.fotos.fotoParaServir(foto!.id, EMPRESA_1));
});

test("hay un tope de fotos por proyecto", async () => {
  for (let i = 0; i < m.fotos.MAX_FOTOS_POR_PROYECTO; i++) await m.fotos.agregarFoto(EMPRESA_2, proyecto2, await imagen(320, 240));
  await assert.rejects(m.fotos.agregarFoto(EMPRESA_2, proyecto2, await imagen(320, 240)), /máximo/);
});

test("borrar una foto la quita de la lista y del almacén", async () => {
  const [foto] = await m.fotos.fotosDe(EMPRESA_2, proyecto2);
  assert.equal(await m.fotos.borrarFoto(EMPRESA_2, foto!.id), true);
  assert.equal(await m.fotos.fotoParaServir(foto!.id, EMPRESA_2), null);
});

test("el logo se procesa, reemplaza al anterior y se sirve por el slug del catálogo", async () => {
  const slug = await m.guardar.asegurarSlugCatalogo(EMPRESA_1, "Aurora");
  await m.fotos.guardarLogo(EMPRESA_1, new Uint8Array(await sharp({ create: { width: 900, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer()));
  const primero = await m.fotos.logoParaServir(slug);
  assert.ok(primero);
  assert.equal((await sharp(primero.datos).metadata()).width, 600);
  await m.fotos.guardarLogo(EMPRESA_1, await imagen(200, 200));
  assert.equal((await sharp((await m.fotos.logoParaServir(slug))!.datos).metadata()).width, 200);
  assert.equal(await m.fotos.logoParaServir("no-existe"), null);
});

test("los colores de la marca se validan", async () => {
  await m.fotos.guardarColores(EMPRESA_1, { primario: "#C0392B", secundario: "#1f2e42", acento: "#f5b041" });
  const { eq } = await import("drizzle-orm");
  const db = await m.bd();
  const [c] = await db.select().from(m.esquema.configuracion).where(eq(m.esquema.configuracion.empresaId, EMPRESA_1));
  assert.deepEqual(c!.marcaColores, { primario: "#c0392b", secundario: "#1f2e42", acento: "#f5b041" });
  await assert.rejects(m.fotos.guardarColores(EMPRESA_1, { primario: "rojo", secundario: "#000000", acento: "#000000" }), /color/);
});
