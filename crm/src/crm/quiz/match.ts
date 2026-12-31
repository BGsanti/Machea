import { isIP } from "node:net";
import { and, asc, count, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { bd } from "@/db/cliente";
import { conEmpresa } from "@/db/contexto";
import { configuracion, eventosQuiz, proyectos } from "@/db/esquema";
import { COLORES_POR_DEFECTO, esSlug, fotosPorProyecto } from "../catalogo/publico";
import { tipografiaPermitida } from "../catalogo/tipografias";
import { huellaDe } from "../formularios/datos";
import { avisarAdminsDelLead, guardarLead } from "../formularios/lead";
import { CAMPO_LLAMADA } from "../formularios/plantillas";
import { normalizarTelefono, type EnvioValido, type RespuestaForm } from "../formularios/validar";
import { ajustesGuardados, paraElQuiz, respuestasLegibles, type AjustesMatch } from "./preguntas";
import { esErrorPrueba } from "../servidor/prueba";
import { envioDeExterno, esquemaExterno, normalizarCuerpo, textoDeAutorizacion, VERSION_AUTORIZACION_EXTERNA } from "./captacion";
import { limpiarAtribucion } from "../meta/tipos";
import { codigoEnTexto } from "../canales/clasificar";
import { JS_VISITA } from "../canales/visita";
import { pixelPublico } from "../meta/conexion";
import { pedirAlServicio, ServicioNoDisponible } from "./servicio";

/**
 * El formulario de match de una empresa del CRM: el quiz de Machea (/experiencia?fuente=crm&f=<slug>) vestido con su
 * marca, con su catálogo y sus preguntas, y con los leads entrando a su CRM. Lo usan las rutas /api/quiz/<slug>/...
 *
 * El CRM es el dueño de los datos; el backend de Machea solo calcula el match y pide la llamada (./servicio.ts).
 * Todo lo que llega del navegador se trata como ajeno: los proyectos se buscan por id DENTRO de la empresa del slug,
 * y lo que viaja al backend (nombre, precio, segmento) sale de la base, no del cuerpo del pedido.
 */

const RAIZ = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const HORA = 3_600_000;
const TOPES = { match: 30, lead: 6, llamada: 3 } as const;
const MAX_FOTOS = 6;
export const FUENTE_MATCH = "Formulario de match";

type Fila = typeof proyectos.$inferSelect;

export interface Respuesta {
  status: number;
  datos: unknown;
}
const respuesta = (status: number, datos: unknown): Respuesta => ({ status, datos });
const error = (status: number, detail: string): Respuesta => respuesta(status, { detail });

// --- La empresa y su catálogo ---------------------------------------------------------------------------------------
interface EmpresaDelQuiz {
  empresaId: string;
  nombre: string;
  slug: string;
  colores: { primario: string; secundario: string; acento: string };
  /** La tipografía de la marca (de la lista permitida) o null. */
  fuente: string | null;
  tieneLogo: boolean;
  ajustes: AjustesMatch;
}

async function empresaDelQuiz(slug: string): Promise<EmpresaDelQuiz | null> {
  if (!esSlug(slug)) return null;
  const db = await bd();
  const [c] = await db.select().from(configuracion).where(eq(configuracion.catalogoSlug, slug));
  // Sin guardar el formulario de match no hay enlaces (ver crm/catalogo/publico.ts): tampoco este.
  if (!c?.catalogoSlug || c.matchPreguntas == null) return null;
  return {
    empresaId: c.empresaId,
    nombre: c.nombreEmpresa,
    slug: c.catalogoSlug,
    colores: c.marcaColores ?? COLORES_POR_DEFECTO,
    fuente: tipografiaPermitida(c.marcaFuente),
    tieneLogo: Boolean(c.logoLlave),
    ajustes: ajustesGuardados(c.matchPreguntas),
  };
}

async function activos(empresaId: string): Promise<Fila[]> {
  const db = await bd();
  return db.select().from(proyectos).where(and(eq(proyectos.empresaId, empresaId), eq(proyectos.activo, true))).orderBy(asc(proyectos.nombre));
}

const urlFoto = (id: string) => `${RAIZ}/api/fotos/${id}`;
const urlProyecto = (p: Fila) => (p.slug ? `${RAIZ}/p/${p.slug}` : "");
const esSegmento = (s: string | null): s is "vis" | "vip" | "no_vis" => s === "vis" || s === "vip" || s === "no_vis";

/** Lo que el modelo puede puntuar (backend/api/servicio.py, ProyectoCatalogo). Null: no entra al match. */
export function paraElModelo(p: Fila) {
  if (p.motivoFueraDelMatch || !p.localidad || !esSegmento(p.tipoVivienda) || !p.precioDesde || p.precioDesde <= 0) return null;
  return {
    id: p.id,
    nombre: p.nombre,
    localidad: p.localidad,
    segmento: p.tipoVivienda,
    precio_desde: p.precioDesde,
    habitaciones: (p.habitaciones ?? []).filter((h) => h >= 0 && h <= 10),
    area_desde: p.areaDesde,
    amenidades: (p.amenidades ?? []).slice(0, 40),
    direccion: p.direccion,
  };
}

/** Un proyecto como lo usa el motor local del quiz (js/matching.js) cuando el modelo no responde. */
function paraElMotorLocal(p: Fila, fotos: string[]) {
  const hab = p.habitaciones ?? [];
  return {
    id: p.id,
    name: p.nombre,
    direccion: p.direccion ?? "",
    barrio: p.barrio ?? "",
    localidad: p.localidad ?? "",
    ciudad: "Bogotá",
    muni: "Bogotá",
    price: p.precioDesde ?? 0,
    area: p.areaDesde ?? 0,
    hab: hab.length ? Math.min(...hab) : 0,
    habMax: hab.length ? Math.max(...hab) : 0,
    banos: p.banos ?? 0,
    vis: p.tipoVivienda === "vis" || p.tipoVivienda === "vip",
    image: fotos[0] ? urlFoto(fotos[0]) : "",
    url: urlProyecto(p),
    amenidades: (p.amenidades ?? []).map((a) => ({ label: a, icon: "", clave: a })),
  };
}

const escaparHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * El script que el quiz carga antes de arrancar (frontend/public/experiencia/index.html). Fija `GDF_CRM` (a dónde
 * mandar el match, los leads y la llamada, y las preguntas de la empresa), viste `GDF_MARCA` con su nombre, logo y
 * colores, y cambia el catálogo del motor local por el de la empresa. Null si el slug no es de nadie.
 */
export async function formularioDelQuiz(slug: string): Promise<string | null> {
  const e = await empresaDelQuiz(slug);
  if (!e) return null;
  const filas = (await activos(e.empresaId)).filter((p) => paraElModelo(p));
  const fotos = await fotosPorProyecto(filas.map((p) => p.id));
  const datos = {
    slug: e.slug,
    base: `${RAIZ}/api/quiz/${e.slug}`,
    catalogo: `${RAIZ}/c/${e.slug}`,
    empresa: e.nombre,
    logo: e.tieneLogo ? `${RAIZ}/api/marca/${e.slug}/logo` : "",
    colores: e.colores,
    // Una de la lista permitida (tipografias.ts) o "": el quiz solo la carga si coincide con ese patrón.
    fuente: e.fuente ?? "",
    // Ya escapado: splashLead se pinta como HTML.
    splashLead: `Responde jugando y descubre cuál de los proyectos de <strong>${escaparHtml(e.nombre)}</strong> encaja contigo.`,
    preguntas: paraElQuiz(e.ajustes),
    pixel: await pixelPublico(e.empresaId),
    proyectos: filas.map((p) => paraElMotorLocal(p, fotos.get(p.id) ?? [])),
  };
  // JSON dentro de un <script>: nada de "</script>" ni separadores de línea de JavaScript.
  const json = JSON.stringify(datos).replace(/</g, "\\u003c").replaceAll(String.fromCharCode(0x2028), "\\u2028").replaceAll(String.fromCharCode(0x2029), "\\u2029");
  return [
    "/* Formulario de match de una empresa del CRM: generado por crm/src/crm/quiz/match.ts. No se guarda en caché. */",
    JS_VISITA,
    "(function (d) {",
    "  window.GDF_CRM = Object.assign({}, window.GDF_CRM || {}, d, { listo: true });",
    "  var M = window.GDF_MARCA || (window.GDF_MARCA = {});",
    "  M.identidad = Object.assign({}, M.identidad || {}, { nombre: d.empresa, logo: d.logo, dominio: '' });",
    "  M.copy = Object.assign({}, M.copy || {}, { splashLead: d.splashLead, disclaimerCatalogo: 'Proyectos publicados por ' + d.empresa + '.' });",
    "  M.crm = d.colores;",
    "  M.crmFuente = d.fuente;",
    "  window.GDF_PROYECTOS = d.proyectos;",
    // De dónde vino la visita y el píxel de la empresa: js/datos.js manda `visita()` con el lead y avisa con `leadEnviado()`.
    "  var V = window.MacheaVisita, evento = '';",
    "  if (V) {",
    "    V.leer(d.slug); V.pixel(d.pixel, d.empresa);",
    "    window.GDF_CRM.visita = function () { evento = V.id(); var a = V.leer(d.slug); a.event_id = evento; return a; };",
    "    window.GDF_CRM.leadEnviado = function () { V.lead(d.pixel, evento); };",
    "  }",
    `})(${json});`,
    "",
  ].join("\n");
}

// --- Topes por persona -------------------------------------------------------------------------------------------------
/** La IP para el backend (sus topes por IP): una válida o la de "no sé", nunca texto libre. */
const ipValida = (ip: string) => (isIP(ip) ? ip : "0.0.0.0");
const ipReal = (ip: string) => (isIP(ip) ? ip : null);

async function superaTope(empresaId: string, tipo: keyof typeof TOPES, ipHash: string): Promise<boolean> {
  const db = await bd();
  const [r] = await db
    .select({ n: count() })
    .from(eventosQuiz)
    .where(and(eq(eventosQuiz.empresaId, empresaId), eq(eventosQuiz.tipo, tipo), eq(eventosQuiz.ipHash, ipHash), gte(eventosQuiz.creadoEn, new Date(Date.now() - HORA))));
  return (r?.n ?? 0) >= TOPES[tipo];
}

async function anotar(empresaId: string, evento: Omit<typeof eventosQuiz.$inferInsert, "empresaId">): Promise<string> {
  return conEmpresa(empresaId, async () => {
    const db = await bd();
    const [f] = await db.insert(eventosQuiz).values({ empresaId, ...evento }).returning({ id: eventosQuiz.id });
    return f!.id;
  });
}

// --- Recomendar ------------------------------------------------------------------------------------------------------
const esquemaUsuario = z.record(z.string().max(40), z.union([z.string().max(200), z.number(), z.array(z.string().max(80)).max(40), z.null()]));

interface ApartamentoDelModelo {
  id_proyecto?: unknown;
  imagenes?: string[];
  constructoras?: string[];
  url_ficha?: string;
  [k: string]: unknown;
}

export async function recomendarDelQuiz(slug: string, usuario: unknown, ip: string): Promise<Respuesta> {
  const e = await empresaDelQuiz(slug);
  if (!e) return error(404, "Este formulario no existe.");
  const u = esquemaUsuario.safeParse(usuario);
  if (!u.success || Object.keys(u.data).length > 30) return error(400, "Las respuestas del formulario no son válidas.");
  const ipHash = huellaDe(ip);
  if (await superaTope(e.empresaId, "match", ipHash)) return error(429, "Hiciste muchos match seguidos. Intenta de nuevo en un rato.");

  const filas = await activos(e.empresaId);
  const catalogo = filas.map(paraElModelo).filter((p) => p !== null);
  if (!catalogo.length) return error(422, "Esta empresa todavía no tiene proyectos que entren al match.");

  let r;
  try {
    r = await pedirAlServicio<{ apartamentos?: ApartamentoDelModelo[]; [k: string]: unknown }>("/recomendar", { empresa: e.nombre, catalogo, usuario: u.data });
  } catch (x) {
    if (!(x instanceof ServicioNoDisponible)) throw x;
    console.warn("[quiz] el match no está disponible:", x.message);
    return error(503, "El match no está disponible en este momento.");
  }
  if (r.status !== 200) return respuesta(r.status >= 500 ? 502 : r.status, r.datos);

  // Solo lo que es de esta empresa (el modelo no debería devolver otra cosa, pero no se le cree), con sus fotos.
  const porId = new Map(filas.map((p) => [p.id, p]));
  const aptos = (r.datos.apartamentos ?? []).filter((a) => typeof a.id_proyecto === "string" && porId.has(a.id_proyecto));
  const fotos = await fotosPorProyecto(aptos.map((a) => a.id_proyecto as string));
  const apartamentos = aptos.map((a) => {
    const p = porId.get(a.id_proyecto as string)!;
    return { ...a, imagenes: (fotos.get(p.id) ?? []).slice(0, MAX_FOTOS).map(urlFoto), constructoras: [], url_ficha: urlProyecto(p) };
  });
  await anotar(e.empresaId, { tipo: "match", ipHash, datos: { proyectos: apartamentos.length } });
  return respuesta(200, { ...r.datos, apartamentos });
}

// --- Lead ------------------------------------------------------------------------------------------------------------
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const esquemaLead = z.object({
  nombre: z.string().trim().min(1).max(80),
  apellido: z.string().trim().max(80).optional().default(""),
  correo: z.string().trim().toLowerCase().max(160).optional().default(""),
  telefono: z.string().max(30),
  respuestas: z.record(z.string().max(40), z.unknown()).optional().default({}),
  resultados: z
    .array(z.object({ id: z.string().max(64), nombre: z.string().max(200), score: z.number().nullable().optional() }))
    .max(20)
    .optional()
    .default([]),
  autorizacion: z.object({ version: z.string().max(40), texto: z.string().max(2000), aceptada_en: z.string().max(40) }).nullable(),
  /** De dónde vino la visita (canales/visita.ts). Una versión vieja del quiz no lo manda. */
  atribucion: z.unknown().optional(),
});

export async function leadDelQuiz(slug: string, cuerpo: unknown, ip: string, agente?: string | null): Promise<Respuesta> {
  const e = await empresaDelQuiz(slug);
  if (!e) return error(404, "Este formulario no existe.");
  const c = esquemaLead.safeParse(cuerpo);
  if (!c.success) return error(400, "Los datos no son válidos.");
  const datos = c.data;
  if (!datos.autorizacion) return error(400, "Necesitamos tu autorización para guardar tus datos.");
  const tel = normalizarTelefono(datos.telefono);
  if (!tel) return error(400, "Ese número no parece un celular válido.");
  if (datos.correo && !EMAIL.test(datos.correo)) return error(400, "Ese correo no parece válido.");
  const ipHash = huellaDe(ip);
  if (await superaTope(e.empresaId, "lead", ipHash)) return error(429, "Ya enviaste varias solicitudes. Intenta de nuevo más tarde.");

  // Sus mejores matches, solo de proyectos activos de esta empresa.
  const nombres = new Map((await activos(e.empresaId)).map((p) => [p.id, p.nombre]));
  const mejores = datos.resultados.filter((r) => nombres.has(r.id)).map((r) => ({ nombre: nombres.get(r.id)!, score: r.score ?? null }));
  const respuestas: RespuestaForm[] = respuestasLegibles(datos.respuestas, e.ajustes);
  if (mejores.length) {
    const valor = mejores.slice(0, 5).map((x) => (x.score === null ? x.nombre : `${x.nombre} (${Math.round(x.score)} %)`)).join(", ");
    respuestas.push({ clave: "match", etiqueta: "Sus mejores matches", valor });
  }
  const envio: EnvioValido = {
    lead: {
      nombre: datos.nombre,
      apellidos: datos.apellido || "(sin apellido)",
      telefono: tel.telefono,
      email: datos.correo || null,
      compania: null,
      cargo: null,
      ciudad: "Bogotá",
      interes: mejores[0]?.nombre ?? null,
    },
    digitos: tel.digitos,
    respuestas,
  };
  const a = datos.autorizacion;
  const atribucion = limpiarAtribucion({ ...(datos.atribucion && typeof datos.atribucion === "object" ? datos.atribucion : {}), agente });
  try {
    const id = await conEmpresa(e.empresaId, async () => {
      const { candidatoId, nuevo } = await guardarLead(e.empresaId, envio, FUENTE_MATCH, { entrada: "match", atribucion, ip: ipReal(ip) });
      const db = await bd();
      const [f] = await db
        .insert(eventosQuiz)
        .values({ empresaId: e.empresaId, tipo: "lead", ipHash, candidatoId, consentimiento: { version: a.version, texto: a.texto, aceptadaEn: a.aceptada_en } })
        .returning({ id: eventosQuiz.id });
      await avisarAdminsDelLead(e.empresaId, envio, FUENTE_MATCH, candidatoId, nuevo);
      return f!.id;
    });
    return respuesta(200, { ok: true, id });
  } catch (x) {
    console.error("[quiz] no se pudo guardar un lead:", x);
    return error(500, "No pudimos guardar tus datos. Intenta de nuevo en un momento.");
  }
}

// --- El formulario nativo de la empresa (paquete de captación) ---------------------------------------------------------
const FUENTE_EXTERNA = "Formulario de su sitio";
const TOPE_DIARIO_EXTERNO = { navegador: 150, conClave: 600 } as const;

/**
 * Un lead que llega del formulario que la empresa ya tiene en su sitio (por el script de captación o por un webhook).
 * Mismas defensas que el resto: autorización obligatoria, teléfono válido, topes por IP y por día, robots descartados.
 * `conClave`: el pedido trae la clave de la empresa (webhook), así que no se limita por IP, solo por el tope del día.
 */
export async function leadExterno(slug: string, cuerpo: unknown, ip: string, conClave: boolean, agente?: string | null, canal?: string | null): Promise<Respuesta> {
  if (!esSlug(slug)) return error(404, "Este formulario no existe.");
  const db = await bd();
  const [c] = await db.select({ empresaId: configuracion.empresaId, nombre: configuracion.nombreEmpresa }).from(configuracion).where(eq(configuracion.catalogoSlug, slug));
  if (!c) return error(404, "Este formulario no existe.");
  const r = esquemaExterno.safeParse(normalizarCuerpo(cuerpo));
  if (!r.success) return error(400, "Faltan datos: se necesitan al menos el nombre y el celular.");
  const datos = r.data;
  if (datos.trampa) return respuesta(200, { ok: true }); // un robot llenó el campo escondido: todo salió "bien" y no se guarda nada
  if (!datos.autoriza) return error(400, "Falta la autorización de la persona para guardar sus datos.");
  const tel = normalizarTelefono(datos.telefono);
  if (!tel) return error(400, "Ese número no parece un celular válido.");
  if (datos.correo && !EMAIL.test(datos.correo)) return error(400, "Ese correo no parece válido.");
  const ipHash = huellaDe(ip);
  if (!conClave && (await superaTope(c.empresaId, "lead", ipHash))) return error(429, "Ya enviaste varias solicitudes. Intenta de nuevo más tarde.");
  const [dia] = await db
    .select({ n: count() })
    .from(eventosQuiz)
    .where(and(eq(eventosQuiz.empresaId, c.empresaId), eq(eventosQuiz.tipo, "lead"), gte(eventosQuiz.creadoEn, new Date(Date.now() - 24 * HORA))));
  if ((dia?.n ?? 0) >= (conClave ? TOPE_DIARIO_EXTERNO.conClave : TOPE_DIARIO_EXTERNO.navegador)) return error(429, "Este formulario recibió demasiadas solicitudes hoy.");

  const envio = envioDeExterno(datos, tel);
  const fuente = datos.fuente || FUENTE_EXTERNA;
  // De dónde vino (utm, fbclid, cookies del píxel, id del evento): el script lo manda; un webhook puede mandarlo con los mismos nombres.
  // Un webhook lo manda el servidor de Zapier o Make: su IP y su agente no son los de la persona y no se usan.
  const crudo = (cuerpo && typeof cuerpo === "object" ? cuerpo : {}) as Record<string, unknown>;
  const sinPrefijo = (v: unknown) => (v == null ? undefined : String(v).replace(/^[a-z]{1,3}:(?=\d)/, ""));
  const atribucion = limpiarAtribucion({
    ...crudo,
    // Los nombres de los formularios instantáneos de Meta (sus exportaciones ponen «l:», «c:», «as:» y «ag:» antes del número).
    lead_id: sinPrefijo(crudo.lead_id ?? crudo.leadgen_id),
    campaign_id: sinPrefijo(crudo.campaign_id),
    adset_id: sinPrefijo(crudo.adset_id),
    ad_id: sinPrefijo(crudo.ad_id),
    mc: canal || crudo.mc || codigoEnTexto(datos.mensaje),
    pagina: datos.pagina,
    ...(conClave ? {} : { agente }),
  });
  const aceptadaEn = new Date().toISOString();
  try {
    await conEmpresa(c.empresaId, async () => {
      const { candidatoId, nuevo } = await guardarLead(c.empresaId, envio, fuente, { entrada: conClave ? "webhook" : "sitio", atribucion, ip: conClave ? null : ipReal(ip) });
      await db.insert(eventosQuiz).values({
        empresaId: c.empresaId,
        tipo: "lead",
        ipHash,
        candidatoId,
        datos: { via: conClave ? "webhook" : "script", pagina: datos.pagina ?? null },
        consentimiento: { version: VERSION_AUTORIZACION_EXTERNA, texto: datos.texto_autorizacion || textoDeAutorizacion(c.nombre), aceptadaEn },
      });
      await avisarAdminsDelLead(c.empresaId, envio, fuente, candidatoId, nuevo);
    });
  } catch (x) {
    // La prueba gratis llegó a su tope o venció: el lead no entra, y a quien llenó el formulario no se le explica nada interno.
    if (esErrorPrueba(x)) return error(403, "Este formulario no está recibiendo solicitudes por ahora.");
    console.error("[captacion] no se pudo guardar un lead del formulario del sitio:", x);
    return error(500, "No pudimos guardar tus datos. Intenta de nuevo en un momento.");
  }
  // «Quiero que me llamen ahora»: solo si el interés es un proyecto activo de la empresa. Un fallo no deshace el lead.
  await llamadaDesdeFormulario(c.empresaId, envio, ip);
  return respuesta(200, { ok: true });
}

// --- Llamada de Manuela ------------------------------------------------------------------------------------------------
interface Persona {
  nombre: string;
  telefono: string;
  afiliado?: boolean;
  rango_ingreso?: string;
  edad?: number;
  personas_a_cargo?: number;
  entorno_deseado?: string;
  autoriza_compartir?: boolean;
  version_autorizacion?: string;
  // Casilla aparte «llámame ahora» (js/consentimiento.js del formulario): el backend decide si cuenta.
  autoriza_llamada_inmediata?: boolean;
  version_autorizacion_llamada?: string;
  texto_autorizacion_llamada?: string;
  autorizacion_llamada_en?: string;
}

async function pedirLlamada(empresaId: string, p: Fila, persona: Persona, ip: string): Promise<Respuesta> {
  const ipHash = huellaDe(ip);
  if (await superaTope(empresaId, "llamada", ipHash)) return error(429, "Ya pediste varias llamadas. Intenta de nuevo más tarde.");
  let r;
  try {
    r = await pedirAlServicio("/llamar", {
      ...persona,
      empresa_id: empresaId, // si la empresa ya tiene su agente de voz, la llamada sale con él
      ip_visitante: ipValida(ip),
      proyecto: { nombre: p.nombre, localidad: p.localidad, segmento: esSegmento(p.tipoVivienda) ? p.tipoVivienda : null, precio_desde: p.precioDesde },
    });
  } catch (x) {
    if (!(x instanceof ServicioNoDisponible)) throw x;
    console.warn("[quiz] la llamada no está disponible:", x.message);
    return error(503, "No pudimos pedir la llamada en este momento.");
  }
  if (r.status === 200) await anotar(empresaId, { tipo: "llamada", ipHash, datos: { proyecto: p.nombre } });
  return respuesta(r.status, r.datos);
}

const esquemaLlamada = z.object({
  nombre: z.string().trim().min(1).max(120),
  telefono: z.string().max(30),
  afiliado: z.boolean().optional(),
  rango_ingreso: z.string().max(60).optional(),
  edad: z.number().int().min(18).max(125).optional(),
  personas_a_cargo: z.number().int().min(0).max(20).optional(),
  entorno_deseado: z.string().max(300).optional(),
  autoriza_compartir: z.boolean().optional(),
  version_autorizacion: z.string().max(40).optional(),
  autoriza_llamada_inmediata: z.boolean().optional(),
  version_autorizacion_llamada: z.string().max(40).optional(),
  texto_autorizacion_llamada: z.string().max(700).optional(),
  autorizacion_llamada_en: z.string().max(40).optional(),
  apartamento: z.object({ id_proyecto: z.string().uuid().optional() }).passthrough(),
});

export async function llamadaDelQuiz(slug: string, cuerpo: unknown, ip: string): Promise<Respuesta> {
  const e = await empresaDelQuiz(slug);
  if (!e) return error(404, "Este formulario no existe.");
  const c = esquemaLlamada.safeParse(cuerpo);
  if (!c.success) return error(400, "Los datos de la llamada no son válidos.");
  const { apartamento, ...persona } = c.data;
  const p = (await activos(e.empresaId)).find((x) => x.id === apartamento.id_proyecto);
  if (!p) return error(400, "Elige uno de los proyectos para que te llamemos.");
  return pedirLlamada(e.empresaId, p, persona, ip);
}

/**
 * La casilla "Quiero que me llamen ahora" del formulario de una página de proyecto (/p/<slug>, plantilla
 * «apartamento»). El lead ya quedó guardado: un fallo aquí se registra y no se le muestra a la persona.
 */
export async function llamadaDesdeFormulario(empresaId: string, envio: EnvioValido, ip: string): Promise<void> {
  if (!envio.respuestas.some((r) => r.clave === CAMPO_LLAMADA && r.valor === "Sí")) return;
  const interes = envio.lead.interes;
  const p = interes ? (await activos(empresaId)).find((x) => x.nombre === interes) : undefined;
  if (!p) {
    console.warn("[quiz] pidió llamada sin un proyecto activo de la empresa; no se llama.");
    return;
  }
  const nombre = [envio.lead.nombre, envio.lead.apellidos].filter((x) => x && x !== "(sin apellido)").join(" ") || "Cliente";
  try {
    const r = await pedirLlamada(empresaId, p, { nombre, telefono: envio.digitos }, ip);
    if (r.status !== 200) console.warn("[quiz] la llamada del formulario no salió:", r.status, r.datos);
  } catch (x) {
    console.error("[quiz] error pidiendo la llamada del formulario:", x);
  }
}
