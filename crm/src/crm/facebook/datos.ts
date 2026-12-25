import { and, asc, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { conEmpresa } from "@/db/contexto";
import { eventosQuiz, facebookLeads, facebookPaginas } from "@/db/esquema";
import { avisarAdminsDelLead, guardarLead } from "../formularios/lead";
import { normalizarTelefono, partirNombre, type EnvioValido, type RespuestaForm } from "../formularios/validar";
import { cifrar, descifrar } from "../meta/cifrado";
import { limpiarAtribucion } from "../meta/tipos";
import { esErrorPrueba } from "../servidor/prueba";
import { telefonoValido } from "../validacion";
import { appDeFacebook, desuscribir, ErrorFacebook, leerLead, suscribir, type LeadDeFacebook, type PaginaFacebook } from "./graph";

/** Las páginas de Facebook de cada empresa y los leads de sus formularios instantáneos. */
export interface PaginaVisible {
  id: string;
  nombre: string;
  activa: boolean;
  ultimoLeadEn: string | null;
  ultimoError: string | null;
}

export async function paginasDe(empresaId: string): Promise<PaginaVisible[]> {
  const db = await bd();
  const filas = await db.select().from(facebookPaginas).where(eq(facebookPaginas.empresaId, empresaId)).orderBy(asc(facebookPaginas.nombre));
  return filas.map((f) => ({ id: f.id, nombre: f.nombre, activa: f.activa, ultimoLeadEn: f.ultimoLeadEn?.toISOString() ?? null, ultimoError: f.ultimoError }));
}

/**
 * Guarda las páginas que la persona eligió en Facebook. Con una sola, queda encendida de una vez. Una página que ya le manda leads
 * a otra empresa de Machea no se toca. Devuelve cuántas quedaron y cuántas estaban ocupadas.
 */
export async function guardarPaginas(empresaId: string, usuarioId: string, paginas: PaginaFacebook[]): Promise<{ guardadas: number; ocupadas: number; encendida: string | null }> {
  const db = await bd();
  const ids: { id: string; nombre: string; activa: boolean }[] = [];
  for (const p of paginas) {
    const valores = { empresaId, nombre: p.nombre, tokenCifrado: cifrar(p.token), conectadaPorId: usuarioId, ultimoError: null, actualizadoEn: new Date() };
    const [f] = await db
      .insert(facebookPaginas)
      .values({ paginaId: p.id, ...valores })
      .onConflictDoUpdate({
        target: facebookPaginas.paginaId,
        set: { ...valores, activa: sql`${facebookPaginas.activa} and ${facebookPaginas.empresaId} = ${empresaId}` },
        setWhere: sql`${facebookPaginas.empresaId} = ${empresaId} or not ${facebookPaginas.activa}`,
      })
      .returning({ id: facebookPaginas.id, nombre: facebookPaginas.nombre, activa: facebookPaginas.activa });
    if (f) ids.push(f);
  }
  const encendida = ids.length === 1 && !ids[0]!.activa ? ids[0]! : null;
  if (encendida) await encender(empresaId, encendida.id);
  return { guardadas: ids.length, ocupadas: paginas.length - ids.length, encendida: encendida?.nombre ?? null };
}

const una = (empresaId: string, id: string) => and(eq(facebookPaginas.id, id), eq(facebookPaginas.empresaId, empresaId));

async function filaDe(empresaId: string, id: string) {
  const db = await bd();
  const [f] = await db.select().from(facebookPaginas).where(una(empresaId, id));
  if (!f) throw new ErrorFacebook("Esa página ya no está conectada.");
  return f;
}

export async function encender(empresaId: string, id: string): Promise<void> {
  const app = appDeFacebook();
  if (!app) throw new ErrorFacebook("Machea todavía no ha encendido la conexión con Facebook.");
  const f = await filaDe(empresaId, id);
  await suscribir(app, f.paginaId, descifrar(f.tokenCifrado));
  const db = await bd();
  await db.update(facebookPaginas).set({ activa: true, ultimoError: null, actualizadoEn: new Date() }).where(una(empresaId, id));
}

/** Deja de recibir y borra el permiso guardado. Los leads que ya entraron se quedan. */
export async function quitar(empresaId: string, id: string): Promise<void> {
  const f = await filaDe(empresaId, id);
  const app = appDeFacebook();
  // Si Facebook ya no acepta el permiso, igual se quita de aquí: sin la fila, los avisos se ignoran.
  if (app && f.activa) await desuscribir(app, f.paginaId, descifrar(f.tokenCifrado)).catch(() => undefined);
  const db = await bd();
  await db.delete(facebookPaginas).where(una(empresaId, id));
}

// --- Los avisos ---------------------------------------------------------------------------------------------------------------

const numero = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");

/** Anota los leads que trae un aviso (ya con la firma comprobada). Devuelve los que son nuevos y de una página conectada. */
export async function anotarAviso(cuerpo: unknown): Promise<string[]> {
  const entradas = (cuerpo as { object?: string; entry?: unknown[] } | null)?.object === "page" ? ((cuerpo as { entry?: unknown[] }).entry ?? []) : [];
  const avisos = entradas
    .flatMap((e) => (e as { changes?: { field?: string; value?: Record<string, unknown> }[] }).changes ?? [])
    .filter((c) => c.field === "leadgen" && c.value)
    .map((c) => ({ leadgenId: numero(c.value!.leadgen_id), paginaId: numero(c.value!.page_id), formularioId: numero(c.value!.form_id) || null, anuncioId: numero(c.value!.ad_id) || null }))
    .filter((a) => /^\d{5,25}$/.test(a.leadgenId) && a.paginaId);
  if (!avisos.length) return [];
  const db = await bd();
  const paginas = new Map((await db.select().from(facebookPaginas).where(and(inArray(facebookPaginas.paginaId, avisos.map((a) => a.paginaId)), eq(facebookPaginas.activa, true)))).map((p) => [p.paginaId, p.empresaId]));
  const filas = avisos.flatMap((a) => (paginas.has(a.paginaId) ? [{ ...a, empresaId: paginas.get(a.paginaId)!, proximoIntentoEn: new Date() }] : []));
  if (!filas.length) return [];
  return (await db.insert(facebookLeads).values(filas).onConflictDoNothing().returning({ id: facebookLeads.leadgenId })).map((f) => f.id);
}

/** Cuánto esperar después de cada intento fallido, en minutos. Meta guarda los leads 90 días. */
const ESPERAS = [2, 15, 60, 360, 1440, 1440, 1440];

/** Busca y guarda los leads anotados. `ids`: solo esos (recién avisados); sin `ids`, los que quedaron pendientes (cron). */
export async function procesarLeads(ids?: string[], presupuestoMs = 20_000): Promise<{ listos: number; pendientes: number }> {
  const app = appDeFacebook();
  const cuenta = { listos: 0, pendientes: 0 };
  if (!app || ids?.length === 0) return cuenta;
  const db = await bd();
  const fin = Date.now() + presupuestoMs;
  const toca = and(eq(facebookLeads.estado, "pendiente"), isNotNull(facebookLeads.proximoIntentoEn), lte(facebookLeads.proximoIntentoEn, new Date()));
  const filas = await db.select({ id: facebookLeads.leadgenId }).from(facebookLeads).where(ids ? and(toca, inArray(facebookLeads.leadgenId, ids)) : toca).orderBy(asc(facebookLeads.proximoIntentoEn)).limit(50);
  for (const { id } of filas) {
    if (Date.now() > fin) break;
    // Se toma corriendo su próximo intento: el aviso y el cron no guardan el mismo lead dos veces.
    const [f] = await db
      .update(facebookLeads)
      .set({ intentos: sql`${facebookLeads.intentos} + 1`, proximoIntentoEn: new Date(Date.now() + 5 * 60_000) })
      .where(and(eq(facebookLeads.leadgenId, id), eq(facebookLeads.estado, "pendiente"), lte(facebookLeads.proximoIntentoEn, new Date())))
      .returning();
    if (!f) continue;
    const dejar = (v: Partial<typeof facebookLeads.$inferInsert>) => db.update(facebookLeads).set({ proximoIntentoEn: null, ...v }).where(eq(facebookLeads.leadgenId, id));
    const [pagina] = await db.select().from(facebookPaginas).where(and(eq(facebookPaginas.paginaId, f.paginaId), eq(facebookPaginas.empresaId, f.empresaId)));
    if (!pagina) {
      await dejar({ estado: "descartado", detalle: "La página se desconectó antes de leer el lead." });
      continue;
    }
    try {
      const lead = await leerLead(app, id, descifrar(pagina.tokenCifrado));
      const candidatoId = await guardar(f.empresaId, pagina.nombre, id, lead);
      await dejar({ estado: "listo", candidatoId, detalle: null });
      await db.update(facebookPaginas).set({ ultimoLeadEn: new Date(), ultimoError: null }).where(eq(facebookPaginas.id, pagina.id));
      cuenta.listos++;
    } catch (e) {
      const tipo = e instanceof ErrorFacebook ? e.tipo : esErrorPrueba(e) ? "prueba" : "nuestro";
      const detalle = e instanceof ErrorFacebook || esErrorPrueba(e) ? (e as Error).message : "No se pudo guardar.";
      if (tipo === "nuestro") console.error("[facebook] lead:", e instanceof Error ? e.message : e);
      const espera = ESPERAS[f.intentos - 1];
      if (tipo === "nada" || espera === undefined) await dejar({ estado: "error", detalle });
      else {
        await dejar({ detalle, proximoIntentoEn: new Date(Date.now() + espera * 60_000) });
        cuenta.pendientes++;
      }
      if (tipo === "token" || tipo === "prueba") await db.update(facebookPaginas).set({ ultimoError: detalle }).where(eq(facebookPaginas.id, pagina.id));
    }
  }
  return cuenta;
}

/** Al reconectar una página, o al pasar a un plan, los leads que quedaron esperando entran de una vez. */
export async function reintentarYa(empresaId: string): Promise<void> {
  const db = await bd();
  await db.update(facebookLeads).set({ proximoIntentoEn: new Date() }).where(and(eq(facebookLeads.empresaId, empresaId), eq(facebookLeads.estado, "pendiente")));
}

const CONOCIDOS: Record<string, string> = {
  full_name: "nombre", nombre_completo: "nombre", nombre: "nombre", first_name: "primero", last_name: "apellidos", apellidos: "apellidos",
  phone_number: "telefono", phone: "telefono", teléfono: "telefono", telefono: "telefono", celular: "telefono", whatsapp_number: "telefono",
  email: "email", correo: "email", correo_electrónico: "email", correo_electronico: "email", city: "ciudad", ciudad: "ciudad",
};

/** Las respuestas del formulario, con los campos que ya conoce el CRM en su lugar y lo demás como «lo que contestó». */
export function envioDeFacebook(leadgenId: string, l: LeadDeFacebook): EnvioValido {
  const v: Record<string, string> = {};
  const respuestas: RespuestaForm[] = [];
  for (const c of l.campos) {
    const campo = CONOCIDOS[c.nombre.toLowerCase()];
    if (campo && !v[campo]) v[campo] = c.valor;
    else respuestas.push({ clave: c.nombre.slice(0, 60), etiqueta: legible(c.nombre), valor: legible(c.valor) });
  }
  const tel = normalizarTelefono(v.telefono ?? "");
  const nombre = v.primero ? { nombre: v.primero, apellidos: v.apellidos ?? "(sin apellido)" } : partirNombre([v.nombre, v.apellidos].filter(Boolean).join(" ") || "Interesado");
  const interes = respuestas.find((r) => /proyecto|inmueble|interes|interés/i.test(r.clave))?.valor ?? null;
  return {
    lead: { ...nombre, telefono: tel?.telefono ?? (telefonoValido(v.telefono ?? "") ? v.telefono! : ""), email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email ?? "") ? v.email!.toLowerCase() : null, compania: null, cargo: null, ciudad: v.ciudad ?? null, interes },
    // Sin un teléfono reconocible, la persona se identifica por este envío: no se confunde con nadie.
    digitos: tel?.digitos ?? `fb${leadgenId}`,
    respuestas,
  };
}
/** Meta manda «¿qué_buscas?» y «apartamento_nuevo». */
const legible = (t: string) => (/\s/.test(t) ? t : t.replace(/_/g, " ")).replace(/^./, (c) => c.toUpperCase());

const VERSION_AUTORIZACION = "facebook-v1";

async function guardar(empresaId: string, pagina: string, leadgenId: string, l: LeadDeFacebook): Promise<string> {
  const envio = envioDeFacebook(leadgenId, l);
  const a = l.anuncio;
  const fuente = `Facebook · ${pagina}`;
  return conEmpresa(empresaId, async () => {
    const { candidatoId, nuevo } = await guardarLead(empresaId, envio, fuente, {
      entrada: "facebook",
      llegada: `Llenó un formulario de Facebook de «${pagina}».`,
      // Meta ya contó este lead al llenarse el formulario; lo que falta contarle es qué pasó después, y para eso va el lead_id.
      sinMeta: true,
      atribucion: limpiarAtribucion({ lead_id: leadgenId, ad_id: a?.id, ad_name: a?.nombre, adset_id: a?.conjuntoId, adset_name: a?.conjunto, campaign_id: a?.campanaId, campaign_name: a?.campana, utm_source: a ? undefined : "facebook" }),
    });
    const db = await bd();
    await db.insert(eventosQuiz).values({
      empresaId,
      tipo: "facebook",
      ipHash: "",
      candidatoId,
      datos: { leadgenId },
      consentimiento: { version: VERSION_AUTORIZACION, texto: `Datos recogidos en un formulario instantáneo de Facebook de «${pagina}», con la política de privacidad que la empresa puso en ese formulario.`, aceptadaEn: (l.creadoEn ?? new Date()).toISOString() },
    });
    await avisarAdminsDelLead(empresaId, envio, fuente, candidatoId, nuevo);
    return candidatoId;
  });
}
