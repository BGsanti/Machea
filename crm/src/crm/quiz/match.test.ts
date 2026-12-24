import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before, beforeEach } from "node:test";

// El formulario de match de una empresa del CRM (src/crm/quiz/match.ts). Base propia, dos empresas, backend falso.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-quiz-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
delete process.env.DATABASE_URL;
process.env.MACHEA_API_URL = "https://backend.prueba";
process.env.MACHEA_SERVICIO_SECRETO = "s".repeat(40);

type Modulos = {
  bd: typeof import("@/db/cliente").bd;
  esquema: typeof import("@/db/esquema");
  guardar: typeof import("../catalogo/guardar");
  match: typeof import("./match");
  servicio: typeof import("./servicio");
};
let m: Modulos;
const EMPRESA_1 = "13131313-1313-4313-8313-131313131313";
const EMPRESA_2 = "24242424-2424-4424-8424-242424242424";
let slug1 = "";
let slug2 = "";
const ids: Record<string, string> = {};

const fila = (nombre: string, extra: Record<string, unknown> = {}) => ({
  proyecto: {
    nombre, ciudad: "Bogotá", localidad: "Suba", barrio: "Gratamira", direccion: "Cl 1 # 2-3", precioDesde: 300_000_000,
    tipoVivienda: "vis", habitaciones: [2, 3], banos: 2, areaDesde: 54, amenidades: ["Piscina"], operacion: "venta" as const,
    descripcion: null, sitioWeb: null, ...extra,
  },
  fueraDelMatch: null as string | null,
});

interface Pedido { url: string; cuerpo: Record<string, unknown> }
let pedidos: Pedido[] = [];
let respuesta: { status: number; datos: unknown } = { status: 200, datos: {} };

before(async () => {
  const [{ bd }, esquema, guardar, match, servicio, { inicializarOrganizacion }] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/esquema"),
    import("../catalogo/guardar"),
    import("./match"),
    import("./servicio"),
    import("@/crm/servidor/inicializar"),
  ]);
  m = { bd, esquema, guardar, match, servicio };
  const db = await bd();
  await db.insert(esquema.empresas).values([{ id: EMPRESA_1, nombre: "Aurora" }, { id: EMPRESA_2, nombre: "Otra" }]);
  await db.insert(esquema.usuarios).values([
    { id: "u-quiz-1", empresaId: EMPRESA_1, name: "Dueña", email: "quiz1@prueba.example", rol: "admin", emailVerified: true },
    { id: "u-quiz-2", empresaId: EMPRESA_2, name: "Otro", email: "quiz2@prueba.example", rol: "admin", emailVerified: true },
  ]);
  await inicializarOrganizacion("u-quiz-1", EMPRESA_1, "Aurora");
  await inicializarOrganizacion("u-quiz-2", EMPRESA_2, "Otra");
  await guardar.guardarCatalogo(EMPRESA_1, null, [
    fila("Suba Park"),
    fila("Torre Chapinero", { localidad: "Chapinero", tipoVivienda: "no_vis", precioDesde: 700_000_000 }),
    { ...fila("Cali Sol", { ciudad: "Cali", localidad: null }), fueraDelMatch: "Fuera de Bogotá" },
  ]);
  await guardar.guardarCatalogo(EMPRESA_2, null, [fila("Ajeno")]);
  slug1 = await guardar.asegurarSlugCatalogo(EMPRESA_1, "Aurora");
  slug2 = await guardar.asegurarSlugCatalogo(EMPRESA_2, "Otra");
  // Los enlaces existen cuando la empresa guarda su formulario de match.
  await db.update(esquema.configuracion).set({ matchPreguntas: { ajustes: {}, ocultas: [], extras: [] } });
  for (const p of await db.select().from(esquema.proyectos)) ids[p.nombre] = p.id;
  await db.insert(esquema.fotosProyecto).values({ empresaId: EMPRESA_1, proyectoId: ids["Suba Park"]!, orden: 0, llave: "e1/suba/1.webp", tipo: "image/webp", ancho: 10, alto: 10, bytes: 10 });

  servicio.usarFetchDelServicio(async (url, init) => {
    pedidos.push({ url: String(url), cuerpo: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(respuesta.datos), { status: respuesta.status, headers: { "content-type": "application/json" } });
  });
});

beforeEach(() => {
  pedidos = [];
  respuesta = { status: 200, datos: {} };
});

after(() => {
  m.servicio.usarFetchDelServicio(null);
  rmSync(carpeta, { recursive: true, force: true });
});

const USUARIO = { tipo_vivienda: 1, salario: 2, personas_a_cargo: 1, edad: 30, Localidad: 11, numero_habitaciones: 2 };
const AUTORIZACION = { version: "marca-v1", texto: "Autorizo a Aurora…", aceptada_en: "2026-12-01T10:00:00Z" };
let ipN = 0;
const ipNueva = () => `10.0.0.${++ipN}`;

test("formulario.js: la marca y solo los proyectos que entran al match, sin poder romper el <script>", async () => {
  const db = await m.bd();
  await db.update(m.esquema.configuracion).set({ nombreEmpresa: "Aurora </script><script>alert(1)</script>" }).where(
    (await import("drizzle-orm")).eq(m.esquema.configuracion.empresaId, EMPRESA_1),
  );
  const js = await m.match.formularioDelQuiz(slug1);
  assert.ok(js);
  assert.ok(!js.includes("</script>"), "el nombre no cierra la etiqueta");
  assert.ok(js.includes("Suba Park") && js.includes("Torre Chapinero"));
  assert.ok(!js.includes("Cali Sol"), "fuera del match: no entra al motor local");
  assert.ok(!js.includes(EMPRESA_1), "no expone el id de la empresa");
  assert.ok(js.includes(`/api/fotos/`), "la portada de Suba Park");
  assert.equal(await m.match.formularioDelQuiz("no-existe"), null);
  await db.update(m.esquema.configuracion).set({ nombreEmpresa: "Aurora" }).where((await import("drizzle-orm")).eq(m.esquema.configuracion.empresaId, EMPRESA_1));
});

test("formulario.js: lleva la tipografía de la marca solo si es de la lista permitida", async () => {
  const { eq } = await import("drizzle-orm");
  const db = await m.bd();
  const fijar = (marcaFuente: string | null) => db.update(m.esquema.configuracion).set({ marcaFuente }).where(eq(m.esquema.configuracion.empresaId, EMPRESA_1));
  const fuenteDe = async () => /"fuente":"([^"]*)"/.exec((await m.match.formularioDelQuiz(slug1))!)![1];
  assert.equal(await fuenteDe(), "", "sin tipografía: vacío");
  await fijar("Montserrat");
  assert.equal(await fuenteDe(), "Montserrat");
  assert.ok((await m.match.formularioDelQuiz(slug1))!.includes("M.crmFuente = d.fuente;"), "el script se la pasa al tema del quiz");
  await fijar('x"; alert(1); "');
  assert.equal(await fuenteDe(), "", "una fuente fuera de la lista no llega al quiz");
  await fijar(null);
});

test("recomendar: manda al modelo solo el catálogo de esa empresa que entra al match y vuelve con sus fotos", async () => {
  respuesta = {
    status: 200,
    datos: { apartamentos: [{ id_proyecto: ids["Suba Park"], nombre_proyecto: "Suba Park", compatibilidad: 91, constructoras: ["Aurora"], imagenes: [] }] },
  };
  const r = await m.match.recomendarDelQuiz(slug1, USUARIO, ipNueva());
  assert.equal(r.status, 200);
  assert.equal(pedidos.length, 1);
  assert.ok(pedidos[0]!.url.endsWith("/api/servicio/recomendar"));
  const catalogo = pedidos[0]!.cuerpo.catalogo as { id: string; nombre: string; segmento: string }[];
  assert.deepEqual(catalogo.map((p) => p.nombre).sort(), ["Suba Park", "Torre Chapinero"]);
  assert.equal(catalogo.find((p) => p.nombre === "Torre Chapinero")!.segmento, "no_vis");
  const apto = (r.datos as { apartamentos: { imagenes: string[]; constructoras: string[]; url_ficha: string }[] }).apartamentos[0]!;
  assert.equal(apto.imagenes.length, 1);
  assert.match(apto.imagenes[0]!, /\/api\/fotos\/[0-9a-f-]{36}$/);
  assert.deepEqual(apto.constructoras, [], "no se nombra a la empresa como otra marca");
  assert.match(apto.url_ficha, /\/p\/suba-park/);
});

test("recomendar: un id que no es de esta empresa se descarta, y sin backend responde 503", async () => {
  respuesta = { status: 200, datos: { apartamentos: [{ id_proyecto: ids["Ajeno"], nombre_proyecto: "Ajeno", compatibilidad: 99 }] } };
  const r = await m.match.recomendarDelQuiz(slug1, USUARIO, ipNueva());
  assert.deepEqual((r.datos as { apartamentos: unknown[] }).apartamentos, []);
  const antes = process.env.MACHEA_SERVICIO_SECRETO;
  process.env.MACHEA_SERVICIO_SECRETO = "";
  assert.equal((await m.match.recomendarDelQuiz(slug1, USUARIO, ipNueva())).status, 503);
  process.env.MACHEA_SERVICIO_SECRETO = antes;
  assert.equal((await m.match.recomendarDelQuiz("no-existe", USUARIO, ipNueva())).status, 404);
});

test("lead: entra al CRM de la empresa con las respuestas legibles, sus matches y la autorización", async () => {
  const { eq } = await import("drizzle-orm");
  const r = await m.match.leadDelQuiz(slug1, {
    nombre: "Ana", apellido: "Pérez", correo: "ana@correo.example", telefono: "3001234567",
    respuestas: { ingresos: "2–4 SMMLV", zona: "Suba", inventada: "x" },
    resultados: [{ id: ids["Suba Park"], nombre: "Suba Park", score: 91 }, { id: ids["Ajeno"], nombre: "Ajeno", score: 99 }],
    autorizacion: AUTORIZACION,
  }, ipNueva());
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  const db = await m.bd();
  const [c] = await db.select().from(m.esquema.candidatos).where(eq(m.esquema.candidatos.origenExterno, "tel:3001234567"));
  assert.ok(c);
  assert.equal(c.empresaId, EMPRESA_1);
  assert.equal(c.interes, "Suba Park");
  const respuestas = c.respuestas as { clave: string; valor: string }[];
  assert.ok(respuestas.some((x) => x.clave === "ingresos" && x.valor === "2 a 4 SMMLV"));
  assert.ok(respuestas.some((x) => x.clave === "match" && x.valor.includes("Suba Park") && !x.valor.includes("Ajeno")));
  assert.ok(!respuestas.some((x) => x.clave === "inventada"));
  const [ev] = await db.select().from(m.esquema.eventosQuiz).where(eq(m.esquema.eventosQuiz.candidatoId, c.id));
  assert.equal(ev?.tipo, "lead");
  assert.equal(ev?.consentimiento?.version, "marca-v1");
  const otra = await db.select().from(m.esquema.candidatos).where(eq(m.esquema.candidatos.empresaId, EMPRESA_2));
  assert.equal(otra.length, 0, "la otra empresa no ve nada");
});

test("lead: sin autorización, con teléfono malo o demasiadas veces desde la misma IP, no entra", async () => {
  const base = { nombre: "Beto", apellido: "", correo: "", telefono: "3017654321", respuestas: {}, resultados: [], autorizacion: AUTORIZACION };
  assert.equal((await m.match.leadDelQuiz(slug1, { ...base, autorizacion: null }, ipNueva())).status, 400);
  assert.equal((await m.match.leadDelQuiz(slug1, { ...base, telefono: "123" }, ipNueva())).status, 400);
  assert.equal((await m.match.leadDelQuiz(slug1, { ...base, correo: "no-es-correo" }, ipNueva())).status, 400);
  const ip = ipNueva();
  const estados: number[] = [];
  for (let i = 0; i < 7; i++) estados.push((await m.match.leadDelQuiz(slug1, { ...base, telefono: `30200000${10 + i}` }, ip)).status);
  assert.deepEqual(estados, [200, 200, 200, 200, 200, 200, 429]);
});

test("llamar: usa los datos del proyecto guardados en el CRM y la IP de la persona; un proyecto de otra empresa no", async () => {
  respuesta = { status: 200, datos: { status: "mock_enqueued", payload_enviado: {} } };
  const pedido = {
    nombre: "Ana Pérez", telefono: "3001234567", afiliado: false, rango_ingreso: "2 a 4 SMMLV", edad: 31, personas_a_cargo: 1,
    entorno_deseado: "Piscina", apartamento: { id_proyecto: ids["Suba Park"], nombre_proyecto: "Inventado", precio_desde_cop: 1 },
  };
  const ip = ipNueva();
  const r = await m.match.llamadaDelQuiz(slug1, pedido, ip);
  assert.equal(r.status, 200);
  const enviado = pedidos[0]!.cuerpo as { ip_visitante: string; proyecto: { nombre: string; precio_desde: number; segmento: string } };
  assert.equal(enviado.ip_visitante, ip);
  assert.equal(enviado.proyecto.nombre, "Suba Park", "el nombre sale del CRM, no del navegador");
  assert.equal(enviado.proyecto.precio_desde, 300_000_000);
  assert.equal(enviado.proyecto.segmento, "vis");
  pedidos = [];
  const ajena = await m.match.llamadaDelQuiz(slug1, { ...pedido, apartamento: { id_proyecto: ids["Ajeno"] } }, ipNueva());
  assert.equal(ajena.status, 400);
  assert.equal(pedidos.length, 0, "no se pidió nada al backend");
  assert.equal((await m.match.llamadaDelQuiz(slug2, pedido, ipNueva())).status, 400, "Suba Park no es de la otra empresa");
});

test("llamar: la casilla «llámame ahora» viaja al backend con su prueba (versión, texto y hora) y solo si es booleana/corta", async () => {
  respuesta = { status: 200, datos: { status: "mock_enqueued" } };
  pedidos = [];
  const pedido = {
    nombre: "Ana Pérez", telefono: "3001234567", apartamento: { id_proyecto: ids["Suba Park"] },
    autoriza_llamada_inmediata: true, version_autorizacion_llamada: "llamada-ahora-v1",
    texto_autorizacion_llamada: "Autorizo a Machea a llamarme ahora mismo.", autorizacion_llamada_en: "2026-12-23T22:00:00.000Z",
  };
  assert.equal((await m.match.llamadaDelQuiz(slug1, pedido, ipNueva())).status, 200);
  const enviado = pedidos[0]!.cuerpo as Record<string, unknown>;
  assert.equal(enviado.autoriza_llamada_inmediata, true);
  assert.equal(enviado.version_autorizacion_llamada, "llamada-ahora-v1");
  assert.equal(enviado.texto_autorizacion_llamada, "Autorizo a Machea a llamarme ahora mismo.");
  pedidos = [];
  const mala = await m.match.llamadaDelQuiz(slug1, { ...pedido, texto_autorizacion_llamada: "x".repeat(701) }, ipNueva());
  assert.equal(mala.status, 400);
  assert.equal(pedidos.length, 0);
});

test("captar: el formulario nativo de la empresa entra al CRM con su autorización; sin ella, robots o un slug ajeno, no", async () => {
  const { and, eq } = await import("drizzle-orm");
  const db = await m.bd();
  const candidato = async (digitos: string) =>
    (await db.select().from(m.esquema.candidatos).where(and(eq(m.esquema.candidatos.empresaId, EMPRESA_1), eq(m.esquema.candidatos.origenExterno, `tel:${digitos}`))))[0];

  const sin = await m.match.leadExterno(slug1, { nombre: "Ana Pérez", telefono: "3109990001" }, ipNueva(), false);
  assert.equal(sin.status, 400, "sin autorización no se guarda");
  assert.equal(await candidato("3109990001"), undefined);

  assert.equal((await m.match.leadExterno(slug1, { nombre: "Ana", telefono: "no-es-un-telefono", autoriza: "on" }, ipNueva(), false)).status, 400);
  assert.equal((await m.match.leadExterno(slug1, { nombre: "Ana", telefono: "3109990001", correo: "roto", autoriza: "on" }, ipNueva(), false)).status, 400);
  assert.equal((await m.match.leadExterno("no-existe", { nombre: "Ana", telefono: "3109990001", autoriza: "on" }, ipNueva(), false)).status, 404);
  assert.equal((await m.match.leadExterno(slug2, { nombre: "Otra", telefono: "3109990002", autoriza: "on" }, ipNueva(), false)).status, 200, "cada slug guarda en su empresa");
  assert.equal(await candidato("3109990002"), undefined, "el lead de la otra empresa no cae en esta");

  const robot = await m.match.leadExterno(slug1, { nombre: "Bot", telefono: "3109990003", autoriza: "on", website: "https://spam.example" }, ipNueva(), false);
  assert.equal(robot.status, 200, "al robot se le dice que salió bien");
  assert.equal(await candidato("3109990003"), undefined, "y no se guarda nada");

  // Con los nombres de otro sistema (Elementor/Zapier): «Teléfono», «E-mail», «Mensaje», «Acepto».
  const ok = await m.match.leadExterno(
    slug1,
    { Nombre: "Juan Felipe Gómez Pérez", "Teléfono": "310 999 0004", "E-mail": "juan@correo.com", Mensaje: "Quiero ver el piloto", Acepto: "on", pagina: "https://aurora.co/contacto" },
    ipNueva(),
    false,
  );
  assert.equal(ok.status, 200);
  const c = await candidato("3109990004");
  assert.ok(c, "el lead quedó en el CRM de la empresa");
  assert.equal(c.nombre, "Juan Felipe");
  assert.equal(c.apellidos, "Gómez Pérez");
  assert.equal(c.email, "juan@correo.com");
  assert.equal(c.origen, "formulario_empresa");
  const [evento] = await db.select().from(m.esquema.eventosQuiz).where(eq(m.esquema.eventosQuiz.candidatoId, c.id));
  assert.equal(evento?.consentimiento?.version, "externo-v1", "la autorización queda guardada con versión, texto y fecha");
  assert.ok(evento?.consentimiento?.texto.includes("Aurora"));
  assert.ok(evento?.consentimiento?.aceptadaEn);
  assert.equal(pedidos.length, 0, "sin pedir la llamada no se llama a nadie");
});

test("captar: el tope por IP frena a un navegador, pero un webhook con clave no se frena por IP", async () => {
  const ip = ipNueva();
  const estados: number[] = [];
  for (let i = 0; i < 7; i++) estados.push((await m.match.leadExterno(slug1, { nombre: "Persona", telefono: `31099910${10 + i}`, autoriza: "si" }, ip, false)).status);
  assert.deepEqual(estados, [200, 200, 200, 200, 200, 200, 429]);
  const con = await m.match.leadExterno(slug1, { nombre: "Webhook", telefono: "3109991099", autoriza: "si" }, ip, true);
  assert.equal(con.status, 200, "con la clave de la empresa, la misma IP sigue pasando");
});

test("captar: «llámame ahora» solo llama si el interés es un proyecto activo de la empresa", async () => {
  respuesta = { status: 200, datos: { status: "mock_enqueued" } };
  await m.match.leadExterno(slug1, { nombre: "Ana", telefono: "3109992001", autoriza: "on", llamar: "on", interes: "Proyecto Inventado" }, ipNueva(), false);
  assert.equal(pedidos.length, 0, "un proyecto que no es de la empresa no dispara la llamada");
  await m.match.leadExterno(slug1, { nombre: "Ana", telefono: "3109992002", autoriza: "on", interes: "Suba Park" }, ipNueva(), false);
  assert.equal(pedidos.length, 0, "sin marcar la llamada, tampoco");
  await m.match.leadExterno(slug1, { nombre: "Ana", telefono: "3109992003", autoriza: "on", llamar: "on", interes: "Suba Park" }, ipNueva(), false);
  assert.equal(pedidos.length, 1);
  assert.ok(pedidos[0]!.url.endsWith("/llamar"));
  assert.equal((pedidos[0]!.cuerpo.proyecto as { nombre: string }).nombre, "Suba Park");
});

test("llamar: el formulario de una página de proyecto pide la llamada solo si marcó la casilla", async () => {
  respuesta = { status: 200, datos: { status: "mock_enqueued" } };
  const envio = (llamar: boolean) => ({
    lead: { nombre: "Caro", apellidos: "Díaz", telefono: "+57 300 999 8877", email: null, compania: null, cargo: null, ciudad: null, interes: "Suba Park" },
    digitos: "3009998877",
    respuestas: llamar ? [{ clave: "quiere_llamada", etiqueta: "Quiero que me llamen ahora", valor: "Sí" }] : [],
  });
  await m.match.llamadaDesdeFormulario(EMPRESA_1, envio(false), ipNueva());
  assert.equal(pedidos.length, 0);
  await m.match.llamadaDesdeFormulario(EMPRESA_1, envio(true), ipNueva());
  assert.equal(pedidos.length, 1);
  assert.equal((pedidos[0]!.cuerpo.proyecto as { nombre: string }).nombre, "Suba Park");
  pedidos = [];
  await m.match.llamadaDesdeFormulario(EMPRESA_2, envio(true), ipNueva());
  assert.equal(pedidos.length, 0, "Suba Park no es de la otra empresa: no se llama");
});
