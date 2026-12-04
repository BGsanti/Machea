import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

// Las páginas públicas (/c/ y /p/): qué ve una persona de afuera. Base propia, dos empresas.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-publico-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
delete process.env.DATABASE_URL;

type Modulos = {
  bd: typeof import("@/db/cliente").bd;
  esquema: typeof import("@/db/esquema");
  guardar: typeof import("./guardar");
  publico: typeof import("./publico");
  tipos: typeof import("../formularios/tipos");
  plantillas: typeof import("../formularios/plantillas");
};
let m: Modulos;
const EMPRESA_1 = "11111111-1111-4111-8111-111111111111";
const EMPRESA_2 = "22222222-2222-4222-8222-222222222222";
const EMPRESA_3 = "33333333-3333-4333-8333-333333333333";
let slug1 = "";

const fila = (nombre: string) => ({
  proyecto: { nombre, ciudad: "Bogotá", localidad: "Suba", barrio: "Gratamira", direccion: null, precioDesde: 300_000_000, tipoVivienda: "vis", habitaciones: [2, 3], banos: 2, areaDesde: 54, amenidades: ["Piscina"], operacion: "venta" as const, descripcion: "Cerca al portal.", sitioWeb: null },
  fueraDelMatch: null,
});

before(async () => {
  const [{ bd }, esquema, guardar, publico, tipos, plantillas] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/esquema"),
    import("./guardar"),
    import("./publico"),
    import("../formularios/tipos"),
    import("../formularios/plantillas"),
  ]);
  m = { bd, esquema, guardar, publico, tipos, plantillas };
  const db = await bd();
  await db.insert(esquema.empresas).values([
    { id: EMPRESA_1, nombre: "Aurora" },
    { id: EMPRESA_2, nombre: "Otra" },
  ]);
  await guardar.guardarCatalogo(EMPRESA_1, null, [fila("Suba Park"), fila("Torre Norte")]);
  await guardar.guardarCatalogo(EMPRESA_2, null, [fila("Ajeno")]);
  slug1 = await guardar.asegurarSlugCatalogo(EMPRESA_1, "Aurora");
  await guardar.asegurarSlugCatalogo(EMPRESA_2, "Otra");
  // Los enlaces existen cuando la empresa guarda su formulario de match.
  await db.update(esquema.configuracion).set({ matchPreguntas: { ajustes: {}, ocultas: [], extras: [] } });
});

after(() => rmSync(carpeta, { recursive: true, force: true }));

test("la plantilla «apartamento» es un formulario válido, con el proyecto y la casilla de llamada", () => {
  const p = m.plantillas.plantillaFormulario("apartamento", "Aurora");
  assert.ok(m.tipos.esquemaConfig.safeParse(p.config).success);
  const ids = p.config.campos.map((c) => c.id);
  assert.ok(ids.includes(m.plantillas.CAMPO_PROYECTO) && ids.includes(m.plantillas.CAMPO_LLAMADA));
});

test("el catálogo público trae solo los proyectos activos de esa empresa", async () => {
  const c = await m.publico.catalogoPublico(slug1);
  assert.ok(c);
  assert.equal(c.marca.nombre, "Aurora");
  assert.deepEqual(c.proyectos.map((p) => p.nombre), ["Suba Park", "Torre Norte"]);
  assert.ok(!JSON.stringify(c).includes(EMPRESA_1), "no expone el id de la empresa");
  await m.guardar.guardarCatalogo(EMPRESA_1, null, [fila("Suba Park")]);
  assert.deepEqual((await m.publico.catalogoPublico(slug1))!.proyectos.map((p) => p.nombre), ["Suba Park"], "el inactivo ya no sale");
  assert.equal(await m.publico.catalogoPublico("no-existe"), null);
  assert.equal(await m.publico.catalogoPublico("../malo"), null);
});

test("la página de un proyecto: solo si está activo, y sin formulario hasta que se publique", async () => {
  const { eq } = await import("drizzle-orm");
  const db = await m.bd();
  const todos = await db.select().from(m.esquema.proyectos).where(eq(m.esquema.proyectos.empresaId, EMPRESA_1));
  const suba = todos.find((p) => p.nombre === "Suba Park")!;
  const torre = todos.find((p) => p.nombre === "Torre Norte")!;
  const r = await m.publico.proyectoPublico(suba.slug!);
  assert.ok(r);
  assert.deepEqual(r.proyecto.habitaciones, [2, 3]);
  assert.equal(r.formulario, null, "todavía no hay formulario de proyecto");
  assert.equal(await m.publico.proyectoPublico(torre.slug!), null, "Torre Norte quedó inactivo");

  const formId = await m.publico.asegurarFormularioProyecto(EMPRESA_1, null, "Aurora");
  assert.equal(await m.publico.asegurarFormularioProyecto(EMPRESA_1, null, "Aurora"), formId, "se crea una sola vez");
  const conForm = await m.publico.proyectoPublico(suba.slug!);
  assert.ok(conForm?.formulario?.token, "se crea ya publicado: la página tiene su formulario, con su token anti-robots");
  const texto = conForm.formulario.config.consentimiento.texto;
  assert.ok(!/[[\]]/.test(texto), "la autorización no lleva datos por completar entre corchetes");
  assert.ok(texto.includes("Aurora") && texto.includes("equipo@machea.co"));

  // Pausado por la empresa: la página deja de mostrarlo.
  await db.update(m.esquema.formularios).set({ estado: "pausado" }).where(eq(m.esquema.formularios.id, formId));
  assert.equal((await m.publico.proyectoPublico(suba.slug!))!.formulario, null, "pausado no se muestra");
  await m.publico.asegurarFormularioProyecto(EMPRESA_1, null, "Aurora");
  assert.equal((await m.publico.proyectoPublico(suba.slug!))!.formulario, null, "volver a subir el catálogo no reactiva uno que la empresa pausó");
});

test("un formulario de proyecto que quedó en borrador con la autorización vieja se publica con la nueva", async () => {
  const { eq } = await import("drizzle-orm");
  const db = await m.bd();
  await db.insert(m.esquema.empresas).values({ id: EMPRESA_3, nombre: "Tercera" });
  const viejo = m.plantillas.plantillaFormulario("apartamento", "Tercera");
  const [f] = await db
    .insert(m.esquema.formularios)
    .values({ empresaId: EMPRESA_3, nombre: viejo.nombre, slug: "viejo-borrador-prueba", estado: "borrador", config: { ...viejo.config, consentimiento: { activo: true, version: "borrador-1", texto: "Autorizo el tratamiento de mis datos. Para revocar escriba a [correo de la empresa] cuando quiera." } } })
    .returning({ id: m.esquema.formularios.id });
  await db.insert(m.esquema.configuracion).values({ empresaId: EMPRESA_3, nombreEmpresa: "Tercera", formularioProyectoId: f!.id }).onConflictDoUpdate({ target: m.esquema.configuracion.empresaId, set: { formularioProyectoId: f!.id } });
  assert.equal(await m.publico.asegurarFormularioProyecto(EMPRESA_3, null, "Tercera"), f!.id);
  const [despues] = await db.select().from(m.esquema.formularios).where(eq(m.esquema.formularios.id, f!.id));
  assert.equal(despues!.estado, "activo");
  const c = despues!.config as { consentimiento: { texto: string; version: string } };
  assert.ok(!c.consentimiento.texto.includes("[") && c.consentimiento.version === m.plantillas.VERSION_AUTORIZACION_PROYECTO);
});

test("al cambiar el nombre de la empresa, el formulario de proyectos lo sigue, salvo lo que la empresa ya personalizó", async () => {
  const { eq } = await import("drizzle-orm");
  const db = await m.bd();
  const [conf] = await db.select({ id: m.esquema.configuracion.formularioProyectoId }).from(m.esquema.configuracion).where(eq(m.esquema.configuracion.empresaId, EMPRESA_3));
  type Cfg = { marca: { nombre?: string }; consentimiento: { texto: string } };
  const leer = async () => (await db.select().from(m.esquema.formularios).where(eq(m.esquema.formularios.id, conf!.id!)))[0]!.config as Cfg;
  const antes = await leer();
  assert.equal(antes.marca.nombre, "Tercera");

  await m.publico.renombrarEnFormularioProyecto(EMPRESA_3, "Tercera", "Cuarta Constructora");
  const despues = await leer();
  assert.equal(despues.marca.nombre, "Cuarta Constructora", "la marca del formulario sigue al nombre");
  assert.equal(despues.consentimiento.texto, m.plantillas.textoAutorizacionProyecto("Cuarta Constructora"), "y la autorización también");
  assert.ok(!despues.consentimiento.texto.includes("Tercera"));

  // Si la empresa escribió su propio nombre de marca, no se pisa.
  const propio = { ...despues, marca: { ...despues.marca, nombre: "Marca Propia" } };
  await db.update(m.esquema.formularios).set({ config: propio }).where(eq(m.esquema.formularios.id, conf!.id!));
  await m.publico.renombrarEnFormularioProyecto(EMPRESA_3, "Cuarta Constructora", "Quinta");
  const final = await leer();
  assert.equal(final.marca.nombre, "Marca Propia");
  assert.equal(final.consentimiento.texto, m.plantillas.textoAutorizacionProyecto("Quinta"));

  // Nombre vacío o igual: no hace nada.
  await m.publico.renombrarEnFormularioProyecto(EMPRESA_3, "Quinta", "  ");
  await m.publico.renombrarEnFormularioProyecto(EMPRESA_3, "Quinta", "Quinta");
  assert.deepEqual(await leer(), final);
});

test("los enlaces se crean al guardar el formulario de match: antes de eso no hay catálogo ni páginas públicas", async () => {
  const { eq } = await import("drizzle-orm");
  const db = await m.bd();
  const [suba] = await db.select().from(m.esquema.proyectos).where(eq(m.esquema.proyectos.nombre, "Suba Park"));
  assert.ok(await m.publico.catalogoPublico(slug1));
  await db.update(m.esquema.configuracion).set({ matchPreguntas: null }).where(eq(m.esquema.configuracion.empresaId, EMPRESA_1));
  assert.equal(await m.publico.catalogoPublico(slug1), null, "sin guardar, el catálogo no existe");
  assert.equal(await m.publico.proyectoPublico(suba!.slug!), null, "ni la página del proyecto");
  await db.update(m.esquema.configuracion).set({ matchPreguntas: { ajustes: {}, ocultas: [], extras: [] } }).where(eq(m.esquema.configuracion.empresaId, EMPRESA_1));
  assert.ok(await m.publico.catalogoPublico(slug1), "al guardar, aparecen");
});

test("al cargar los proyectos se crea el formulario general, sin pisar lo que la empresa ya personalizó", async () => {
  const { eq } = await import("drizzle-orm");
  const { publicarFormularioGeneral } = await import("../quiz/panel");
  const db = await m.bd();
  const leer = async () => (await db.select({ q: m.esquema.configuracion.matchPreguntas }).from(m.esquema.configuracion).where(eq(m.esquema.configuracion.empresaId, EMPRESA_1)))[0]!.q;
  await db.update(m.esquema.configuracion).set({ matchPreguntas: null }).where(eq(m.esquema.configuracion.empresaId, EMPRESA_1));
  assert.equal(await m.publico.catalogoPublico(slug1), null);
  await publicarFormularioGeneral(EMPRESA_1);
  assert.deepEqual(await leer(), { ajustes: {}, ocultas: [], extras: [] }, "queda con las preguntas de siempre");
  assert.ok(await m.publico.catalogoPublico(slug1), "y el catálogo ya existe");
  const propio = { ajustes: { tipo: { titulo: "¿VIS o No VIS?" } }, ocultas: [], extras: [] };
  await db.update(m.esquema.configuracion).set({ matchPreguntas: propio }).where(eq(m.esquema.configuracion.empresaId, EMPRESA_1));
  await publicarFormularioGeneral(EMPRESA_1);
  assert.deepEqual(await leer(), propio, "volver a cargar proyectos no borra sus cambios");
});

test("la tipografía de la marca llega a las páginas públicas solo si está en la lista permitida", async () => {
  const { eq } = await import("drizzle-orm");
  const db = await m.bd();
  const fijar = (marcaFuente: string | null) => db.update(m.esquema.configuracion).set({ marcaFuente }).where(eq(m.esquema.configuracion.empresaId, EMPRESA_1));
  assert.equal((await m.publico.catalogoPublico(slug1))!.marca.fuente, null, "sin tipografía: la del sistema");
  await fijar("Montserrat");
  assert.equal((await m.publico.catalogoPublico(slug1))!.marca.fuente, "Montserrat");
  await fijar("playfair display");
  assert.equal((await m.publico.catalogoPublico(slug1))!.marca.fuente, "Playfair Display", "se normaliza al nombre exacto");
  await fijar('Evil"; } body { display:none');
  assert.equal((await m.publico.catalogoPublico(slug1))!.marca.fuente, null, "lo que no está en la lista nunca llega a la página");
  await fijar(null);
});

test("el formulario de proyecto de una empresa no aparece en las páginas de otra", async () => {
  const { eq } = await import("drizzle-orm");
  const db = await m.bd();
  const [ajeno] = await db.select().from(m.esquema.proyectos).where(eq(m.esquema.proyectos.empresaId, EMPRESA_2));
  assert.equal((await m.publico.proyectoPublico(ajeno!.slug!))!.formulario, null);
});
