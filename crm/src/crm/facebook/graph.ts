import { createHmac, timingSafeEqual } from "node:crypto";
import { VERSION_GRAPH } from "../meta/capi";

/**
 * Lo que se le pide a Facebook para el botón «Conectar Facebook»: iniciar sesión, ver las páginas de la persona, suscribirse a sus
 * formularios instantáneos y leer cada lead. Este archivo no toca la base de datos.
 *
 * Necesita UNA app de Meta de Machea (con revisión aprobada); las empresas clientes no crean nada. Variables: META_APP_ID,
 * META_APP_SECRET, META_LOGIN_CONFIG_ID (la configuración de «Inicio de sesión con Facebook para empresas») y META_WEBHOOK_VERIFY_TOKEN.
 */
const RAIZ = "https://graph.facebook.com";
const PLAZO_MS = 10_000;

export interface AppFacebook {
  id: string;
  secreto: string;
  config: string;
}
export function appDeFacebook(): AppFacebook | null {
  const { META_APP_ID: id, META_APP_SECRET: secreto, META_LOGIN_CONFIG_ID: config } = process.env;
  return id && secreto && config && process.env.META_WEBHOOK_VERIFY_TOKEN ? { id, secreto, config } : null;
}

/** Para elegir o crear el píxel: la misma app con otra configuración, que pide `ads_management` y un usuario del sistema (no vence). */
export function appDePixel(): AppFacebook | null {
  const { META_APP_ID: id, META_APP_SECRET: secreto, META_PIXEL_CONFIG_ID: config } = process.env;
  return id && secreto && config ? { id, secreto, config } : null;
}

/** `token`: hay que volver a conectar la página. `espera`: se intenta después. `nada`: ese lead ya no existe. */
export class ErrorFacebook extends Error {
  constructor(
    mensaje: string,
    public tipo: "token" | "espera" | "nada" | "otro" = "otro",
  ) {
    super(mensaje);
    this.name = "ErrorFacebook";
  }
}

async function pedir(ruta: string, app: AppFacebook, o: { token?: string; q?: Record<string, string>; metodo?: "GET" | "POST" | "DELETE" } = {}): Promise<Record<string, unknown>> {
  const q = new URLSearchParams(o.q);
  // Con esta prueba, un token robado no sirve sin el secreto de la app.
  if (o.token) q.set("appsecret_proof", createHmac("sha256", app.secreto).update(o.token).digest("hex"));
  let r: Response;
  let j: Record<string, unknown>;
  try {
    r = await fetch(`${RAIZ}/${VERSION_GRAPH}/${ruta}?${q}`, {
      method: o.metodo ?? "GET",
      headers: o.token ? { authorization: `Bearer ${o.token}` } : {},
      cache: "no-store",
      signal: AbortSignal.timeout(PLAZO_MS),
    });
    j = (await r.json()) as Record<string, unknown>;
  } catch {
    throw new ErrorFacebook("Facebook no respondió. Intenta de nuevo en un momento.", "espera");
  }
  const e = j.error as { code?: number; error_subcode?: number } | undefined;
  if (!r.ok || e) {
    const c = e?.code;
    if (c === 190 || c === 102) throw new ErrorFacebook("Facebook cerró el permiso de esta página. Vuelve a conectarla.", "token");
    if (c === 10 || (c !== undefined && c >= 200 && c < 300)) throw new ErrorFacebook("Falta un permiso de Facebook. Vuelve a conectar y acepta todos los permisos.", "token");
    if (c === 100 && e?.error_subcode === 33) throw new ErrorFacebook("Facebook ya no tiene ese lead.", "nada");
    if (r.status >= 500 || c === 1 || c === 2 || c === 4 || c === 17 || c === 32 || c === 613) throw new ErrorFacebook("Facebook pidió esperar un momento.", "espera");
    throw new ErrorFacebook(`Facebook rechazó el pedido (código ${c ?? r.status}).`);
  }
  return j;
}

/** La pantalla de Facebook donde la persona elige sus páginas. Los permisos están en la configuración, no aquí. */
export function urlDeFacebook(app: AppFacebook, regreso: string, estado: string): string {
  const q = new URLSearchParams({ client_id: app.id, redirect_uri: regreso, config_id: app.config, response_type: "code", override_default_response_type: "true", state: estado });
  return `https://www.facebook.com/${VERSION_GRAPH}/dialog/oauth?${q}`;
}

export interface PaginaFacebook {
  id: string;
  nombre: string;
  token: string;
}

/** Del código con que vuelve la persona a un token que no vence a las dos horas. */
export async function tokenDelCodigo(app: AppFacebook, codigo: string, regreso: string): Promise<string> {
  const secreto = { client_id: app.id, client_secret: app.secreto };
  const corto = await pedir("oauth/access_token", app, { q: { ...secreto, redirect_uri: regreso, code: codigo } });
  if (typeof corto.access_token !== "string") throw new ErrorFacebook("Facebook no completó la conexión. Intenta de nuevo.");
  const largo = await pedir("oauth/access_token", app, { q: { ...secreto, grant_type: "fb_exchange_token", fb_exchange_token: corto.access_token } }).catch(() => corto);
  return typeof largo.access_token === "string" ? largo.access_token : corto.access_token;
}

export interface CuentaPublicitaria {
  id: string;
  nombre: string;
  pixeles: { id: string; nombre: string }[];
}

/** Las cuentas publicitarias que la persona compartió, con sus píxeles. */
export async function cuentasPublicitarias(app: AppFacebook, token: string): Promise<CuentaPublicitaria[]> {
  const r = await pedir("me/adaccounts", app, { token, q: { fields: "id,name,adspixels.limit(50){id,name}", limit: "50" } });
  const lista = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []).filter((x) => typeof x.id === "string");
  return lista(r.data).map((c) => ({
    id: String(c.id),
    nombre: String(c.name ?? "Cuenta publicitaria").slice(0, 120),
    pixeles: lista((c.adspixels as { data?: unknown } | undefined)?.data).map((p) => ({ id: String(p.id), nombre: String(p.name ?? "Píxel").slice(0, 120) })),
  }));
}

/** Sus páginas, cada una con su propio token. */
export async function paginasDelCodigo(app: AppFacebook, codigo: string, regreso: string): Promise<PaginaFacebook[]> {
  const token = await tokenDelCodigo(app, codigo, regreso);
  const paginas: PaginaFacebook[] = [];
  let despues: string | null = null;
  do {
    const r = await pedir("me/accounts", app, { token, q: { fields: "id,name,access_token", limit: "100", ...(despues ? { after: despues } : {}) } });
    for (const p of Array.isArray(r.data) ? (r.data as Record<string, unknown>[]) : []) {
      if (typeof p.id === "string" && typeof p.access_token === "string") paginas.push({ id: p.id, nombre: String(p.name ?? "Página").slice(0, 120), token: p.access_token });
    }
    const paging = r.paging as { next?: string; cursors?: { after?: string } } | undefined;
    despues = paging?.next ? (paging.cursors?.after ?? null) : null;
  } while (despues && paginas.length < 300);
  return paginas;
}

/** Que Facebook avise cada lead nuevo de los formularios de esa página. */
export async function suscribir(app: AppFacebook, paginaId: string, token: string): Promise<void> {
  await pedir(`${paginaId}/subscribed_apps`, app, { token, metodo: "POST", q: { subscribed_fields: "leadgen" } });
}
export async function desuscribir(app: AppFacebook, paginaId: string, token: string): Promise<void> {
  await pedir(`${paginaId}/subscribed_apps`, app, { token, metodo: "DELETE" });
}

export interface LeadDeFacebook {
  campos: { nombre: string; valor: string }[];
  creadoEn: Date | null;
  anuncio: { id: string; nombre?: string; conjuntoId?: string; conjunto?: string; campanaId?: string; campana?: string } | null;
}

export async function leerLead(app: AppFacebook, leadgenId: string, token: string): Promise<LeadDeFacebook> {
  const j = await pedir(leadgenId, app, { token, q: { fields: "created_time,ad_id,field_data" } });
  const campos = (Array.isArray(j.field_data) ? (j.field_data as { name?: unknown; values?: unknown }[]) : []).slice(0, 40).map((f) => ({
    nombre: String(f.name ?? "").slice(0, 120),
    valor: (Array.isArray(f.values) ? f.values.map(String) : []).join(", ").trim().slice(0, 500),
  }));
  const creado = typeof j.created_time === "string" ? new Date(j.created_time) : null;
  let anuncio: LeadDeFacebook["anuncio"] = null;
  if (typeof j.ad_id === "string" && /^\d+$/.test(j.ad_id)) {
    anuncio = { id: j.ad_id };
    // El nombre de la campaña es un extra: sin permiso para verlo, el lead entra igual.
    const a = await pedir(j.ad_id, app, { token, q: { fields: "name,adset{id,name},campaign{id,name}" } }).catch(() => null);
    const de = (v: unknown) => (v && typeof v === "object" ? (v as { id?: string; name?: string }) : {});
    if (a) anuncio = { id: j.ad_id, nombre: a.name as string | undefined, conjuntoId: de(a.adset).id, conjunto: de(a.adset).name, campanaId: de(a.campaign).id, campana: de(a.campaign).name };
  }
  return { campos: campos.filter((c) => c.nombre && c.valor), creadoEn: creado && !Number.isNaN(creado.getTime()) ? creado : null, anuncio };
}

/** ¿El aviso lo mandó Meta? Firma sobre los bytes exactos del cuerpo. */
export function firmaDeMeta(app: AppFacebook, cuerpo: string, cabecera: string | null): boolean {
  const esperada = Buffer.from(`sha256=${createHmac("sha256", app.secreto).update(cuerpo, "utf8").digest("hex")}`);
  const recibida = Buffer.from(cabecera ?? "");
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
}
