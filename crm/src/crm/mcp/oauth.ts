import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { mcpAccesos, mcpTokens, usuarios } from "@/db/esquema";
import { urlSesionDeDesarrollo } from "@/auth/machea";
import { puede, rolDe } from "@/auth/permisos";
import { modoAuth } from "@/auth/servidor";
import { firmar, firmaValida } from "../meta/cifrado";
import { raizPublica } from "../conexiones/raiz";

/**
 * El permiso con que Claude entra al CRM: OAuth 2.1 con PKCE, como lo pide el protocolo MCP
 * (https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization). Cada persona conecta el suyo iniciando sesión en
 * Machea y tocando «Permitir»: nadie copia claves, y Claude ve exactamente lo que esa persona ve en el CRM.
 *
 * - El registro del cliente (RFC 7591) no se guarda: el client_id lleva dentro el nombre y las direcciones de regreso, firmados.
 * - Los códigos (5 min, un solo uso) y los tokens (1 h; el de renovar, 60 días y cambia en cada uso) se guardan solo como SHA-256.
 * - Un código o un token de renovar usado dos veces corta el acceso completo: alguien lo copió.
 */
export const urlMcp = () => `${raizPublica()}/api/mcp`;
export const raizDelRecurso = () => `${raizPublica()}/.well-known/oauth-protected-resource`;
export const PERMISOS_MCP = ["leer", "escribir"] as const;

const MINUTO = 60_000;
const VIDA = { codigo: 5 * MINUTO, acceso: 60 * MINUTO, refresco: 60 * 24 * 60 * MINUTO } as const;
/** Dos pestañas pueden renovar a la vez: el token anterior sirve unos segundos más. */
const GRACIA_MS = 30_000;

const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const aleatorio = (prefijo: string) => `${prefijo}_${randomBytes(32).toString("base64url")}`;

export class ErrorOAuth extends Error {
  constructor(
    public codigo: string,
    mensaje: string,
    public estado = 400,
  ) {
    super(mensaje);
    this.name = "ErrorOAuth";
  }
}

// --- Descubrimiento -----------------------------------------------------------------------------------------------------------

export const recursoProtegido = () => ({
  resource: urlMcp(),
  authorization_servers: [raizPublica()],
  scopes_supported: [...PERMISOS_MCP],
  bearer_methods_supported: ["header"],
  resource_name: "Machea CRM",
});

export const servidorDeAutorizacion = () => ({
  issuer: raizPublica(),
  authorization_endpoint: `${raizPublica()}/conectar`,
  token_endpoint: `${raizPublica()}/api/mcp/token`,
  registration_endpoint: `${raizPublica()}/api/mcp/registro`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: [...PERMISOS_MCP],
});

// --- Clientes -----------------------------------------------------------------------------------------------------------------

/** A dónde puede volver el código: Claude en la web o un programa en el computador de la misma persona. Nada más. */
const DE_CLAUDE = new Set(["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"]);
function enSuComputador(uri: string): URL | null {
  try {
    const u = new URL(uri);
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) && !u.username && !u.hash ? u : null;
  } catch {
    return null;
  }
}
export const regresoPermitido = (uri: string) => uri.length <= 500 && (DE_CLAUDE.has(uri) || enSuComputador(uri) !== null);

export interface ClienteMcp {
  id: string;
  nombre: string;
  regresos: string[];
}

export function registrarCliente(cuerpo: unknown): Record<string, unknown> {
  const c = (cuerpo && typeof cuerpo === "object" ? cuerpo : {}) as Record<string, unknown>;
  const regresos = Array.isArray(c.redirect_uris) ? c.redirect_uris.filter((x): x is string => typeof x === "string") : [];
  if (!regresos.length || regresos.length > 5 || !regresos.every(regresoPermitido)) {
    throw new ErrorOAuth("invalid_redirect_uri", "Solo se puede conectar Claude o un programa en tu propio computador.");
  }
  // eslint-disable-next-line no-control-regex
  const nombre = (typeof c.client_name === "string" ? c.client_name : "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 60) || "Claude";
  const datos = Buffer.from(JSON.stringify({ n: nombre, r: regresos })).toString("base64url");
  return {
    client_id: `${datos}.${firmar("mcp-cliente", datos)}`,
    client_name: nombre,
    redirect_uris: regresos,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
}

export function clienteDe(id: string): ClienteMcp | null {
  const [datos, firma, sobra] = id.split(".");
  if (!datos || !firma || sobra !== undefined || id.length > 5000 || !firmaValida("mcp-cliente", datos, firma)) return null;
  const { n, r } = JSON.parse(Buffer.from(datos, "base64url").toString("utf8")) as { n: string; r: string[] };
  return { id, nombre: n, regresos: r };
}

/** El regreso pedido debe ser uno de los registrados. En el computador de la persona el puerto cambia cada vez (RFC 8252). */
function regresoRegistrado(c: ClienteMcp, uri: string): boolean {
  if (!regresoPermitido(uri)) return false;
  if (c.regresos.includes(uri)) return true;
  const u = enSuComputador(uri);
  return Boolean(u) && c.regresos.some((r) => {
    const x = enSuComputador(r);
    return x !== null && x.hostname === u!.hostname && x.pathname === u!.pathname && x.search === u!.search;
  });
}

// --- La pantalla «Conectar con Claude» ----------------------------------------------------------------------------------------

export interface PedidoMcp {
  cliente: ClienteMcp;
  redirigeA: string;
  reto: string;
  estado: string | null;
  /** Lo que pidió el cliente. Si no pidió nada en especial, la persona elige. */
  pideEscribir: boolean;
}

/** Revisa la dirección con que llegó la persona. Lanza ErrorOAuth: esos errores se muestran aquí y nunca se mandan a otro sitio. */
export function leerPedido(q: Record<string, string | undefined>): PedidoMcp {
  const cliente = clienteDe(q.client_id ?? "");
  if (!cliente) throw new ErrorOAuth("invalid_client", "Esta conexión no es válida. Vuelve a Claude y agrega el conector otra vez.");
  const redirigeA = q.redirect_uri ?? (cliente.regresos.length === 1 ? cliente.regresos[0]! : "");
  if (!regresoRegistrado(cliente, redirigeA)) throw new ErrorOAuth("invalid_request", "La dirección de regreso no es la de Claude. Por seguridad no seguimos.");
  if (q.response_type !== "code") throw new ErrorOAuth("unsupported_response_type", "Claude pidió un tipo de acceso que no usamos.");
  if (q.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge ?? "")) throw new ErrorOAuth("invalid_request", "Falta una comprobación de seguridad. Actualiza Claude e intenta de nuevo.");
  exigirRecurso(q.resource);
  const pedidos = (q.scope ?? "").split(/\s+/).filter(Boolean);
  return { cliente, redirigeA, reto: q.code_challenge!, estado: q.state?.slice(0, 2000) ?? null, pideEscribir: !pedidos.length || pedidos.includes("escribir") };
}

/** El permiso es solo para este CRM: uno pedido para otro servidor no se da (RFC 8707). */
function exigirRecurso(recurso: string | undefined | null): void {
  if (recurso && recurso.replace(/\/+$/, "") !== urlMcp()) throw new ErrorOAuth("invalid_target", "Ese permiso es para otra dirección, no para este CRM.");
}

export function direccionDeRegreso(p: PedidoMcp, r: { code: string } | { error: string }): string {
  const u = new URL(p.redirigeA);
  for (const [k, v] of Object.entries(r)) u.searchParams.set(k, v);
  if (p.estado !== null) u.searchParams.set("state", p.estado);
  return u.toString();
}

/** La persona tocó «Permitir». Devuelve el código de un solo uso. */
export async function permitir(u: Usuario, p: PedidoMcp, escribir: boolean): Promise<string> {
  const db = await bd();
  const [acceso] = await db
    .insert(mcpAccesos)
    .values({ empresaId: u.empresaId, usuarioId: u.id, cliente: p.cliente.nombre, clienteHash: hash(p.cliente.id), escribir: escribir && p.pideEscribir && puede(u.rol, "escribir") })
    .returning({ id: mcpAccesos.id });
  const codigo = aleatorio("mcc");
  await db.insert(mcpTokens).values({ hash: hash(codigo), empresaId: u.empresaId, accesoId: acceso!.id, tipo: "codigo", redirigeA: p.redirigeA, reto: p.reto, venceEn: new Date(Date.now() + VIDA.codigo) });
  return codigo;
}

// --- Tokens -------------------------------------------------------------------------------------------------------------------

type Acceso = typeof mcpAccesos.$inferSelect;

async function darTokens(a: Acceso): Promise<Record<string, unknown>> {
  const db = await bd();
  const acceso = aleatorio("mca");
  const refresco = aleatorio("mcr");
  await db.insert(mcpTokens).values([
    { hash: hash(acceso), empresaId: a.empresaId, accesoId: a.id, tipo: "acceso", venceEn: new Date(Date.now() + VIDA.acceso) },
    { hash: hash(refresco), empresaId: a.empresaId, accesoId: a.id, tipo: "refresco", venceEn: new Date(Date.now() + VIDA.refresco) },
  ]);
  await db.update(mcpAccesos).set({ ultimoUsoEn: new Date() }).where(eq(mcpAccesos.id, a.id));
  return { access_token: acceso, token_type: "Bearer", expires_in: VIDA.acceso / 1000, refresh_token: refresco, scope: a.escribir ? "leer escribir" : "leer" };
}

export async function revocar(accesoId: string): Promise<void> {
  const db = await bd();
  await db.update(mcpAccesos).set({ revocadoEn: new Date() }).where(and(eq(mcpAccesos.id, accesoId), isNull(mcpAccesos.revocadoEn)));
  await db.delete(mcpTokens).where(eq(mcpTokens.accesoId, accesoId));
}

const invalido = () => new ErrorOAuth("invalid_grant", "El permiso venció o ya no sirve. Vuelve a conectar Machea desde Claude.");

/** POST /api/mcp/token: cambia el código, o el token de renovar, por tokens nuevos. */
export async function canjear(f: URLSearchParams): Promise<Record<string, unknown>> {
  const db = await bd();
  const tipo = f.get("grant_type");
  if (tipo !== "authorization_code" && tipo !== "refresh_token") throw new ErrorOAuth("unsupported_grant_type", "Tipo de permiso no soportado.");
  exigirRecurso(f.get("resource"));
  const clienteId = f.get("client_id") ?? "";
  if (!clienteDe(clienteId)) throw new ErrorOAuth("invalid_client", "El cliente no es válido.", 401);
  const crudo = f.get(tipo === "refresh_token" ? "refresh_token" : "code") ?? "";
  const esTipo = tipo === "refresh_token" ? "refresco" : "codigo";
  const [t] = await db
    .select({ token: mcpTokens, acceso: mcpAccesos })
    .from(mcpTokens)
    .innerJoin(mcpAccesos, eq(mcpAccesos.id, mcpTokens.accesoId))
    .where(and(eq(mcpTokens.hash, hash(crudo)), eq(mcpTokens.tipo, esTipo)));
  if (!t || t.acceso.revocadoEn || t.token.venceEn <= new Date() || t.acceso.clienteHash !== hash(clienteId)) throw invalido();
  if (esTipo === "codigo") {
    const reto = createHash("sha256").update(f.get("code_verifier") ?? "").digest("base64url");
    if (reto !== t.token.reto || f.get("redirect_uri") !== t.token.redirigeA) throw invalido();
  }
  // Un solo uso, aunque lleguen dos pedidos a la vez: solo uno marca la fila.
  const [mio] = await db.update(mcpTokens).set({ usadoEn: new Date() }).where(and(eq(mcpTokens.hash, t.token.hash), isNull(mcpTokens.usadoEn))).returning({ hash: mcpTokens.hash });
  if (!mio) {
    const [ahora] = await db.select({ usadoEn: mcpTokens.usadoEn }).from(mcpTokens).where(eq(mcpTokens.hash, t.token.hash));
    const reciente = esTipo === "refresco" && ahora?.usadoEn && Date.now() - ahora.usadoEn.getTime() < GRACIA_MS;
    if (!reciente) {
      await revocar(t.acceso.id);
      throw invalido();
    }
  }
  if (!(await usuarioDe(t.acceso))) throw invalido();
  return darTokens(t.acceso);
}

/** La persona del acceso, con el rol que tiene AHORA. Null si la desactivaron, cambió de empresa o su cuenta ya no está aprobada. */
async function usuarioDe(a: Acceso): Promise<Usuario | null> {
  const db = await bd();
  const [u] = await db
    .select({ id: usuarios.id, nombre: usuarios.name, email: usuarios.email, rol: usuarios.rol })
    .from(usuarios)
    .where(and(eq(usuarios.id, a.usuarioId), eq(usuarios.empresaId, a.empresaId), eq(usuarios.activo, true)));
  if (!u) return null;
  if (modoAuth() === "machea" && !urlSesionDeDesarrollo()) {
    const r = await db.execute<{ estado: string }>(sql`select estado from acceso.cuentas where id::text = ${a.usuarioId}`);
    if (r.rows[0]?.estado !== "aprobada") return null;
  }
  return { ...u, rol: rolDe(u.rol), empresaId: a.empresaId };
}

export interface SesionMcp {
  usuario: Usuario;
  accesoId: string;
  escribir: boolean;
}

export async function sesionDelToken(cabecera: string | null): Promise<SesionMcp | null> {
  const token = /^Bearer (mca_[A-Za-z0-9_-]{43})$/i.exec(cabecera ?? "")?.[1];
  if (!token) return null;
  const db = await bd();
  const [a] = await db
    .select({ acceso: mcpAccesos })
    .from(mcpTokens)
    .innerJoin(mcpAccesos, eq(mcpAccesos.id, mcpTokens.accesoId))
    .where(and(eq(mcpTokens.hash, hash(token)), eq(mcpTokens.tipo, "acceso"), gt(mcpTokens.venceEn, new Date()), isNull(mcpAccesos.revocadoEn)));
  const usuario = a ? await usuarioDe(a.acceso) : null;
  if (!a || !usuario) return null;
  if (!a.acceso.ultimoUsoEn || Date.now() - a.acceso.ultimoUsoEn.getTime() > 5 * MINUTO) await db.update(mcpAccesos).set({ ultimoUsoEn: new Date() }).where(eq(mcpAccesos.id, a.acceso.id));
  return { usuario, accesoId: a.acceso.id, escribir: a.acceso.escribir && puede(usuario.rol, "escribir") };
}

/** Borra lo vencido. Lo llama el cron. */
export async function limpiarMcp(): Promise<void> {
  const db = await bd();
  const ayer = new Date(Date.now() - 24 * 60 * MINUTO);
  await db.delete(mcpTokens).where(lt(mcpTokens.venceEn, ayer));
  await db.delete(mcpAccesos).where(and(isNull(mcpAccesos.ultimoUsoEn), lt(mcpAccesos.creadoEn, ayer)));
}
