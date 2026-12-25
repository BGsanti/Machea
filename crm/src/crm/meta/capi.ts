import { createHash } from "node:crypto";

/**
 * API de Conversiones de Meta (CAPI): el CRM le avisa a Meta lo que pasó con cada lead para que optimice los anuncios de
 * la empresa. Este archivo es puro (sin base de datos): arma el pedido y lo envía; src/crm/meta/eventos.ts decide cuándo.
 *
 * Reglas de Meta que se respetan aquí (https://developers.facebook.com/docs/marketing-api/conversions-api):
 *  - Datos personales con SHA-256, ya normalizados (correo en minúsculas sin espacios; teléfono solo dígitos con código
 *    de país; nombre, apellido y ciudad en minúsculas y sin acentos ni espacios; país en ISO de 2 letras).
 *  - `event_id` + `event_name` iguales a los del píxel del navegador → Meta los une en un solo evento (48 h).
 *  - `event_time` en segundos; no más de 7 días atrás.
 *  - `fbc`/`fbp` y la IP y el agente del navegador NO van con hash.
 */

export const VERSION_GRAPH = (process.env.META_GRAPH_VERSION || "v26.0").replace(/^(?!v)/, "v");
const RAIZ_GRAPH = "https://graph.facebook.com";
const SIETE_DIAS_S = 7 * 24 * 3600;

export const sha256 = (v: string): string => createHash("sha256").update(v).digest("hex");

const sinAcentos = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const letras = (t: string) => sinAcentos(t).toLowerCase().replace(/[^a-z0-9]/g, "");

/** El ID del píxel (dataset): solo dígitos. */
export const esPixelId = (v: string) => /^\d{10,20}$/.test(v.trim());
/** Un token de acceso de Meta: letras, números y unos pocos símbolos, sin espacios y largo. */
export const esTokenMeta = (v: string) => /^[A-Za-z0-9_\-|]{40,600}$/.test(v.trim());
export const esCodigoPrueba = (v: string) => /^TEST[A-Z0-9]{2,20}$/i.test(v.trim());

/** Celular o fijo colombiano → solo dígitos con el 57 delante. Devuelve null si no parece un teléfono. */
export function telefonoParaMeta(valor: string | null | undefined): string | null {
  let d = (valor ?? "").replace(/\D/g, "");
  if (d.startsWith("0057")) d = d.slice(2);
  if (d.length === 10) d = `57${d}`;
  return /^57\d{10}$/.test(d) ? d : null;
}

export interface UsuarioMeta {
  telefono?: string | null;
  correo?: string | null;
  nombre?: string | null;
  apellidos?: string | null;
  ciudad?: string | null;
  /** El id del lead en el CRM: Meta lo usa para reconocer a la misma persona entre eventos. */
  idExterno?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  ip?: string | null;
  /** El id del lead en un formulario instantáneo de Meta. Va sin hash y como número. */
  leadId?: string | null;
  agente?: string | null;
}

/** El bloque `user_data`: lo que Meta usa para encontrar a la persona. Lo que falta simplemente no se manda. */
export function datosDeUsuario(u: UsuarioMeta): Record<string, unknown> {
  const d: Record<string, unknown> = {};
  const tel = telefonoParaMeta(u.telefono);
  if (tel) d.ph = [sha256(tel)];
  const correo = (u.correo ?? "").trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) d.em = [sha256(correo)];
  const nombre = letras((u.nombre ?? "").split(/\s+/)[0] ?? "");
  if (nombre) d.fn = [sha256(nombre)];
  const apellido = letras((u.apellidos ?? "").split(/\s+/)[0] ?? "");
  if (apellido) d.ln = [sha256(apellido)];
  const ciudad = letras(u.ciudad ?? "");
  if (ciudad) d.ct = [sha256(ciudad)];
  d.country = [sha256("co")];
  if (u.idExterno) d.external_id = [sha256(u.idExterno)];
  if (u.fbp && /^fb\.\d\.\d+\.\d+$/.test(u.fbp)) d.fbp = u.fbp;
  if (u.fbc && /^fb\.\d\.\d+\..+$/.test(u.fbc)) d.fbc = u.fbc;
  if (u.leadId) d.lead_id = Number.isSafeInteger(Number(u.leadId)) ? Number(u.leadId) : u.leadId;
  if (u.ip) d.client_ip_address = u.ip;
  if (u.agente) d.client_user_agent = u.agente.slice(0, 500);
  return d;
}

export type FuenteAccion = "website" | "system_generated";

export interface EventoMeta {
  nombre: string;
  eventId: string;
  momento: Date;
  accion: FuenteAccion;
  /** Obligatoria cuando la acción es «website». */
  url?: string | null;
  usuario: UsuarioMeta;
  valor?: number | null;
  moneda?: string;
  propiedades?: Record<string, string | number>;
}

export function eventoParaMeta(e: EventoMeta, ahora: Date = new Date()): Record<string, unknown> {
  // Meta rechaza TODA la solicitud si un evento tiene más de 7 días: se acerca al límite en vez de perder el lote.
  const tiempo = Math.max(Math.floor(e.momento.getTime() / 1000), Math.floor(ahora.getTime() / 1000) - SIETE_DIAS_S + 60);
  const accion: FuenteAccion = e.accion === "website" && e.url ? "website" : "system_generated";
  const ev: Record<string, unknown> = {
    event_name: e.nombre,
    event_time: Math.min(tiempo, Math.floor(ahora.getTime() / 1000)),
    event_id: e.eventId,
    action_source: accion,
    user_data: datosDeUsuario(e.usuario),
  };
  if (accion === "website" && e.url) ev.event_source_url = e.url;
  const custom: Record<string, unknown> = { ...(e.propiedades ?? {}) };
  if (e.valor != null && Number.isFinite(e.valor)) {
    custom.value = e.valor;
    custom.currency = e.moneda ?? "COP";
  }
  if (Object.keys(custom).length) ev.custom_data = custom;
  return ev;
}

export interface ResultadoMeta {
  ok: boolean;
  recibidos?: number;
  trazaId?: string;
  error?: string;
  /** El código de error de Meta (190: token vencido o inválido; 100: parámetro inválido, p. ej. un píxel que no existe). */
  codigo?: number;
}

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

/** Lo que se le dice a la persona cuando Meta responde con un error: sin jerga, y sin repetir el token. */
export function explicarErrorMeta(codigo: number | undefined, mensaje: string | undefined): string {
  if (codigo === 190) return "Meta dice que el token venció o no es válido. Genera uno nuevo en el Administrador de eventos y pégalo otra vez.";
  if (codigo === 100 || codigo === 803) return "Meta no encontró ese píxel, o el token no tiene permiso sobre él. Revisa el ID del píxel y que el token sea de ese mismo píxel.";
  if (codigo === 200 || codigo === 10) return "El token no tiene permiso para enviar eventos a ese píxel.";
  if (codigo === 4 || codigo === 17 || codigo === 32) return "Meta está limitando las solicitudes por un momento. Se reintenta solo en unos minutos.";
  return `Meta rechazó el evento${mensaje ? `: ${mensaje.replace(/access_token=[^&\s]+/g, "access_token=…").slice(0, 200)}` : "."}`;
}

/** Envía eventos a `/{pixel}/events`. Nunca lanza: devuelve `{ ok: false, error }` (el token no sale en el mensaje). */
export async function enviarEventos(o: {
  pixelId: string;
  token: string;
  eventos: Record<string, unknown>[];
  codigoPrueba?: string | null;
  http?: Fetch;
  esperaMs?: number;
}): Promise<ResultadoMeta> {
  const http: Fetch = o.http ?? ((url, init) => fetch(url, init));
  const cuerpo: Record<string, unknown> = { data: o.eventos, partner_agent: "machea-crm" };
  if (o.codigoPrueba) cuerpo.test_event_code = o.codigoPrueba;
  try {
    // Así lo documenta Meta (access_token en la dirección). El token no sale de este archivo: los errores no incluyen la URL.
    const r = await http(`${RAIZ_GRAPH}/${VERSION_GRAPH}/${o.pixelId}/events?access_token=${encodeURIComponent(o.token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(o.esperaMs ?? 5000),
    });
    const j = (await r.json().catch(() => ({}))) as {
      events_received?: number;
      fbtrace_id?: string;
      error?: { code?: number; message?: string; fbtrace_id?: string };
    };
    if (!r.ok || j.error) {
      return { ok: false, codigo: j.error?.code, trazaId: j.error?.fbtrace_id, error: explicarErrorMeta(j.error?.code, j.error?.message) };
    }
    return { ok: true, recibidos: j.events_received ?? o.eventos.length, trazaId: j.fbtrace_id };
  } catch (e) {
    const tiempo = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { ok: false, error: tiempo ? "Meta tardó demasiado en responder." : "No se pudo conectar con Meta." };
  }
}

/**
 * Crea un píxel (dataset) en la cuenta publicitaria de la empresa: POST /act_{id}/adspixels. Necesita un token con permiso
 * `ads_management` sobre esa cuenta, que solo se obtiene con «Iniciar sesión con Facebook» (la app de Machea con acceso
 * avanzado) o con un usuario del sistema de su Business Manager. Hoy NO se ofrece en el panel por eso; queda listo y probado.
 */
export async function crearPixelEnCuenta(o: { cuentaPublicitariaId: string; token: string; nombre: string; http?: Fetch }): Promise<
  { ok: true; pixelId: string } | { ok: false; error: string }
> {
  const cuenta = o.cuentaPublicitariaId.replace(/^act_/, "");
  if (!/^\d{5,20}$/.test(cuenta)) return { ok: false, error: "El ID de la cuenta publicitaria no es válido." };
  const http: Fetch = o.http ?? ((url, init) => fetch(url, init));
  try {
    const r = await http(`${RAIZ_GRAPH}/${VERSION_GRAPH}/act_${cuenta}/adspixels?access_token=${encodeURIComponent(o.token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: o.nombre.slice(0, 100) }),
      signal: AbortSignal.timeout(8000),
    });
    const j = (await r.json().catch(() => ({}))) as { id?: string; error?: { code?: number; message?: string } };
    if (!r.ok || j.error || !j.id) return { ok: false, error: explicarErrorMeta(j.error?.code, j.error?.message) };
    return { ok: true, pixelId: j.id };
  } catch {
    return { ok: false, error: "No se pudo conectar con Meta." };
  }
}
