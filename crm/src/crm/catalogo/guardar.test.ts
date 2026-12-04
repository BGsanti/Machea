import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { ProyectoImportado } from "./importar";

// Guardar el catálogo que sube una empresa. Una base propia en una carpeta temporal, con dos empresas: la segunda
// tiene un proyecto con el mismo nombre para comprobar que nada cruza de una a otra.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-catalogo-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
delete process.env.DATABASE_URL;

type Modulos = {
  bd: typeof import("@/db/cliente").bd;
  esquema: typeof import("@/db/esquema");
  guardar: typeof import("./guardar");
};
let m: Modulos;

const EMPRESA_1 = "11111111-1111-4111-8111-111111111111";
const EMPRESA_2 = "22222222-2222-4222-8222-222222222222";

before(async () => {
  const [{ bd }, esquema, guardar] = await Promise.all([import("@/db/cliente"), import("@/db/esquema"), import("./guardar")]);
  m = { bd, esquema, guardar };
  const db = await bd();
  await db.insert(esquema.empresas).values([
    { id: EMPRESA_1, nombre: "Constructora Aurora" },
    { id: EMPRESA_2, nombre: "Constructora Aurora" },
  ]);
});

after(() => rmSync(carpeta, { recursive: true, force: true }));

const proyecto = (nombre: string, extra: Partial<ProyectoImportado> = {}): ProyectoImportado => ({
  nombre,
  ciudad: "Bogotá",
  localidad: "Suba",
  barrio: null,
  direccion: null,
  precioDesde: 300_000_000,
  tipoVivienda: "vis",
  habitaciones: [2, 3],
  banos: 2,
  areaDesde: 54,
  amenidades: ["Piscina"],
  operacion: "venta",
  descripcion: null,
  sitioWeb: null,
  ...extra,
});
const fila = (p: ProyectoImportado, fueraDelMatch: string | null = null) => ({ proyecto: p, fueraDelMatch });

async function delCatalogo(empresaId: string) {
  const { eq } = await import("drizzle-orm");
  const db = await m.bd();
  const t = m.esquema.proyectos;
  return db.select().from(t).where(eq(t.empresaId, empresaId)).orderBy(t.nombre);
}

test("el slug sale del nombre, sin tildes ni signos", () => {
  assert.equal(m.guardar.baseDeSlug("Torre Fontibón · Etapa 2!", "proyecto"), "torre-fontibon-etapa-2");
  assert.equal(m.guardar.baseDeSlug("***", "proyecto"), "proyecto");
});

test("la primera subida crea los proyectos con todo lo que pide el match", async () => {
  const r = await m.guardar.guardarCatalogo(EMPRESA_1, null, [fila(proyecto("Suba Park")), fila(proyecto("Mirador Cali", { ciudad: "Cali", localidad: null }), "Está fuera de Bogotá")]);
  assert.deepEqual(r, { creados: 2, actualizados: 0, desactivados: 0 });
  const [mirador, suba] = await delCatalogo(EMPRESA_1);
  assert.equal(suba!.localidad, "Suba");
  assert.deepEqual(suba!.habitaciones, [2, 3]);
  assert.deepEqual(suba!.amenidades, ["Piscina"]);
  assert.equal(suba!.tipoVivienda, "vis");
  assert.equal(suba!.precioDesde, 300_000_000);
  assert.equal(suba!.motivoFueraDelMatch, null);
  assert.equal(mirador!.motivoFueraDelMatch, "Está fuera de Bogotá");
  assert.match(suba!.slug ?? "", /^suba-park-[0-9a-f]{4}$/);
  assert.ok(suba!.activo && mirador!.activo);
});

test("volver a subir actualiza por nombre, conserva el id y el slug, y desactiva los que ya no vienen", async () => {
  const antes = await delCatalogo(EMPRESA_1);
  const suba = antes.find((p) => p.nombre === "Suba Park")!;
  const r = await m.guardar.guardarCatalogo(EMPRESA_1, null, [fila(proyecto("SUBA PARK", { precioDesde: 320_000_000 })), fila(proyecto("Nuevo Usme", { localidad: "Usme" }))]);
  assert.deepEqual(r, { creados: 1, actualizados: 1, desactivados: 1 });
  const despues = await delCatalogo(EMPRESA_1);
  const subaDespues = despues.find((p) => p.id === suba.id)!;
  assert.equal(subaDespues.precioDesde, 320_000_000);
  assert.equal(subaDespues.nombre, "SUBA PARK", "el nombre se escribe como viene ahora");
  assert.equal(subaDespues.slug, suba.slug, "el link del proyecto no cambia");
  assert.equal(despues.find((p) => p.nombre === "Mirador Cali")!.activo, false, "no se borra: queda inactivo");
  assert.equal(despues.length, 3);
});

test("un proyecto que vuelve a venir se reactiva", async () => {
  const r = await m.guardar.guardarCatalogo(EMPRESA_1, null, [fila(proyecto("Suba Park")), fila(proyecto("Nuevo Usme")), fila(proyecto("Mirador Cali", { ciudad: "Cali" }), "fuera")]);
  assert.equal(r.creados, 0);
  assert.ok((await delCatalogo(EMPRESA_1)).every((p) => p.activo));
});

test("nunca toca los proyectos de otra empresa, aunque se llamen igual", async () => {
  await m.guardar.guardarCatalogo(EMPRESA_2, null, [fila(proyecto("Suba Park", { precioDesde: 1 }))]);
  const de1 = (await delCatalogo(EMPRESA_1)).find((p) => p.nombre === "Suba Park")!;
  const de2 = (await delCatalogo(EMPRESA_2)).find((p) => p.nombre === "Suba Park")!;
  assert.equal(de1.precioDesde, 300_000_000);
  assert.equal(de2.precioDesde, 1);
  assert.notEqual(de1.slug, de2.slug, "el slug es único entre empresas");
  assert.equal((await delCatalogo(EMPRESA_1)).filter((p) => p.activo).length, 3, "la subida de la empresa 2 no desactivó nada de la 1");
});

test("el catálogo de cada empresa tiene su propio slug, aunque se llamen igual", async () => {
  const s1 = await m.guardar.asegurarSlugCatalogo(EMPRESA_1, "Constructora Aurora");
  const s2 = await m.guardar.asegurarSlugCatalogo(EMPRESA_2, "Constructora Aurora");
  assert.equal(s1, "constructora-aurora", "el primero se queda con el nombre limpio");
  assert.match(s2, /^constructora-aurora-[0-9a-f]{4}$/);
  assert.equal(await m.guardar.asegurarSlugCatalogo(EMPRESA_1, "Otro nombre"), s1, "una vez creado no cambia");
});
