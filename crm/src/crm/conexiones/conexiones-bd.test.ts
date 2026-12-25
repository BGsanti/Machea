import assert from "node:assert/strict";
import dns from "node:dns/promises";
import { syncBuiltinESMExports } from "node:module";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before, beforeEach } from "node:test";

// Conexiones con base de datos: que nadie se duplique, que una empresa no toque lo de otra, y que cada permiso dé solo lo suyo.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-conexiones-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
process.env.AUTH_SECRET = "secreto-de-prueba-0123456789abcdef";
Object.assign(process.env, { META_APP_ID: "111", META_APP_SECRET: "secreto-app-prueba", META_LOGIN_CONFIG_ID: "222", META_WEBHOOK_VERIFY_TOKEN: "verificar-prueba-0123456789" });
delete process.env.DATABASE_URL;
// Sin red: todos los servidores «existen» en una dirección pública; `sinDns` los hace desaparecer.
let sinDns = false;
dns.lookup = (async () => (sinDns ? Promise.reject(new Error("ENOTFOUND")) : [{ address: "93.184.216.34", family: 4 }])) as never;
syncBuiltinESMExports();

const A = "a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1";
const B = "b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2";
const DUENA = { id: "u-a", nombre: "Dueña", email: "a@prueba.example", rol: "admin" as const, empresaId: A };
const ASESOR = { id: "u-as", nombre: "Asesor", email: "as@prueba.example", rol: "asesor" as const, empresaId: A };
const LECTOR = { id: "u-le", nombre: "Lector", email: "le@prueba.example", rol: "lectura" as const, empresaId: A };

async function cargar() {
  const [{ bd }, e, { conEmpresa }, o, ini, datos, sinc, react, oauth, servidor, fb, estado, webhook, mcpRuta, acc, repo] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/esquema"),
    import("@/db/contexto"),
    import("drizzle-orm"),
    import("../servidor/inicializar"),
    import("./datos"),
    import("./sincronizar"),
    import("./reactivar"),
    import("../mcp/oauth"),
    import("../mcp/servidor"),
    import("../facebook/datos"),
    import("../facebook/estado"),
    import("../../app/api/facebook/webhook/route"),
    import("../../app/api/mcp/route"),
    import("../mcp/datos"),
    import("../servidor/repositorio"),
  ]);
  return { bd, e, conEmpresa, o, ini, datos, sinc, react, oauth, servidor, fb, estado, webhook, mcpRuta, acc, repo };
}
let m: Awaited<ReturnType<typeof cargar>>;
type Respuesta = { status?: number; cuerpo: unknown };
let responder: (url: URL, init: RequestInit) => Respuesta;
let pedidos: { url: URL; init: RequestInit }[] = [];
const fetchOriginal = globalThis.fetch;

const hs = (id: string, p: Record<string, string>) => ({ id, properties: p });
const paginaHs = (results: unknown[], after?: string): Respuesta => ({ cuerpo: { results, ...(after ? { paging: { next: { after } } } : {}) } });
const leads = async (empresaId: string) => (await m.bd()).select().from(m.e.candidatos).where(m.o.eq(m.e.candidatos.empresaId, empresaId));
const conexion = async (id: string) => (await (await m.bd()).select().from(m.e.conexionesExternas).where(m.o.eq(m.e.conexionesExternas.id, id)))[0]!;

before(async () => {
  m = await cargar();
  const db = await m.bd();
  await db.insert(m.e.empresas).values([{ id: A, nombre: "Aurora" }, { id: B, nombre: "Otra" }]);
  await db.insert(m.e.usuarios).values([
    { id: "u-a", empresaId: A, name: "Dueña", email: "a@prueba.example", rol: "admin", emailVerified: true },
    { id: "u-as", empresaId: A, name: "Asesor", email: "as@prueba.example", rol: "asesor", emailVerified: true },
    { id: "u-le", empresaId: A, name: "Lector", email: "le@prueba.example", rol: "lectura", emailVerified: true },
    { id: "u-b", empresaId: B, name: "Otro", email: "b@prueba.example", rol: "admin", emailVerified: true },
  ]);
  await m.ini.inicializarOrganizacion("u-a", A, "Aurora");
  await m.ini.inicializarOrganizacion("u-b", B, "Otra");
  globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
    const url = new URL(String(u));
    pedidos.push({ url, init: init ?? {} });
    const r = responder(url, init ?? {});
    return new Response(r.cuerpo === null ? null : JSON.stringify(r.cuerpo), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
});
beforeEach(() => {
  pedidos = [];
  responder = () => ({ status: 500, cuerpo: {} });
});
after(() => {
  globalThis.fetch = fetchOriginal;
  rmSync(carpeta, { recursive: true, force: true });
});

let hubspotA = "";

test("conectar muestra los primeros y no guarda nada hasta confirmar", async () => {
  responder = () => paginaHs([hs("1", { firstname: "Laura", lastname: "Gómez", phone: "3001234567", createdate: "2024-02-01T10:00:00Z" })]);
  assert.ok(!(await m.datos.conectar(A, DUENA, "hubspot", { token: "pat-na1-abc" }, false)).ok, "sin autorización no");
  const r = await m.datos.conectar(A, DUENA, "hubspot", { token: "pat-na1-abc" }, true);
  assert.ok(r.ok, JSON.stringify(r));
  hubspotA = r.conexionId;
  assert.equal(r.muestra[0]!.nombre, "Laura Gómez");
  assert.equal((await leads(A)).filter((l) => l.migradoDe).length, 0);
  const c = await conexion(hubspotA);
  assert.equal(c.estado, "pausada");
  assert.ok(!c.credenciales.includes("pat-na1"), "la clave queda cifrada");
  assert.equal(c.autorizacion?.nombre, "Dueña");
});

test("una clave mala no se guarda y se explica", async () => {
  responder = () => ({ status: 401, cuerpo: { message: "secreto interno" } });
  const r = await m.datos.conectar(B, { id: "u-b", nombre: "Otro" }, "hubspot", { token: "pat-na1-mala" }, true);
  assert.ok(!r.ok && !r.error.includes("secreto interno"));
  assert.equal((await m.datos.conexionesDe(B)).length, 0);
});

test("trae todas las páginas sin repetir a quien ya estaba, y repetir no cambia nada", async () => {
  const db = await m.bd();
  await db.insert(m.e.candidatos).values({ empresaId: A, propietarioId: "u-a", nombre: "Leo", apellidos: "Ya Estaba", compania: "x", telefono: "+57 300 999 8877", estado: "nuevo" });
  // El mismo teléfono en otra empresa no cuenta.
  await db.insert(m.e.candidatos).values({ empresaId: B, propietarioId: "u-b", nombre: "Laura", apellidos: "De B", compania: "x", telefono: "3001234567", estado: "nuevo" });
  responder = (url) =>
    url.searchParams.get("after") === "2"
      ? paginaHs([hs("3", { firstname: "Nadie" }), hs("4", { firstname: "Laura", lastname: "Repetida", phone: "+573001234567" })])
      : paginaHs([hs("1", { firstname: "Laura", lastname: "Gómez", phone: "3001234567", createdate: "2024-02-01T10:00:00Z" }), hs("2", { firstname: "Leo", phone: "3009998877", email: "leo@x.co" })], "2");
  assert.ok(await m.datos.empezar(A, hubspotA, true));
  const r = await m.sinc.sincronizar(A, hubspotA);
  assert.deepEqual({ termino: r.termino, ...r.conteo }, { termino: true, leidos: 4, nuevos: 1, yaEstaban: 2, actualizados: 0, sinDatos: 1 });
  const todos = await leads(A);
  const laura = todos.find((l) => l.migradoDe === "hubspot")!;
  assert.equal(laura.estado, "contactado");
  assert.equal(laura.creadoEn.toISOString(), "2024-02-01T10:00:00.000Z");
  assert.equal(todos.find((l) => l.nombre === "Leo")!.email, "leo@x.co", "se completa lo vacío");
  assert.equal((await db.select().from(m.e.tareas).where(m.o.eq(m.e.tareas.empresaId, A))).filter((t) => t.quienId === laura.id).length, 0, "sin tareas");
  assert.equal((await leads(B)).length, 1);
  const otra = await m.sinc.sincronizar(A, hubspotA);
  assert.equal(otra.conteo.nuevos, 0);
  assert.equal((await leads(A)).length, todos.length);
});

test("la prueba gratis no frena lo que viene de otro CRM, salvo que ya haya vencido", async () => {
  const db = await m.bd();
  const limites = (v: { pruebaLeadsMax: number | null; pruebaVenceEn: Date | null }) => db.update(m.e.empresas).set(v).where(m.o.eq(m.e.empresas.id, A));
  const antes = (await leads(A)).length;
  responder = () => paginaHs([hs("70", { firstname: "Vieja", phone: "3157000070" }), hs("71", { firstname: "Viejo", phone: "3157000071" })]);
  await limites({ pruebaLeadsMax: 1, pruebaVenceEn: new Date(Date.now() - 1000) });
  const vencida = await m.sinc.sincronizar(A, hubspotA);
  assert.match(vencida.tope ?? "", /25 días/);
  assert.equal((await leads(A)).length, antes);
  await limites({ pruebaLeadsMax: 1, pruebaVenceEn: null });
  const llena = await m.sinc.sincronizar(A, hubspotA);
  assert.deepEqual([llena.tope, llena.conteo.nuevos], [null, 2]);
  await limites({ pruebaLeadsMax: null, pruebaVenceEn: null });
  await db.delete(m.e.candidatos).where(m.o.inArray(m.e.candidatos.nombre, ["Vieja", "Viejo"]));
});

test("otra empresa no puede sincronizar, pausar ni quitar una conexión ajena", async () => {
  assert.equal((await m.sinc.sincronizar(B, hubspotA)).ocupada, true);
  await m.datos.pausar(B, hubspotA);
  await m.datos.desconectar(B, hubspotA);
  assert.equal(await m.datos.empezar(B, hubspotA, false), false);
  const c = await conexion(hubspotA);
  assert.equal(c.estado, "activa");
  assert.ok(c.credenciales);
});

test("una falla de red de un momento no desconecta: se reintenta más tarde", async () => {
  sinDns = true;
  const r = await m.sinc.sincronizar(A, hubspotA);
  sinDns = false;
  assert.ok(r.error);
  const c = await conexion(hubspotA);
  assert.equal(c.estado, "activa");
  assert.ok(c.proximaEn! > new Date());
});

test("si la clave vence, queda por reconectar y el cron no insiste; pausar durante la carga manda", async () => {
  responder = () => ({ status: 401, cuerpo: {} });
  assert.ok((await m.sinc.sincronizar(A, hubspotA)).error);
  let c = await conexion(hubspotA);
  assert.equal(c.estado, "error");
  assert.equal(c.proximaEn, null);
  await m.datos.empezar(A, hubspotA, true);
  const db = await m.bd();
  // Se pausa «mientras» HubSpot contesta.
  let pausa: Promise<unknown> = Promise.resolve();
  responder = () => {
    pausa = m.datos.pausar(A, hubspotA);
    return paginaHs([]);
  };
  await m.sinc.sincronizar(A, hubspotA);
  await pausa;
  c = await conexion(hubspotA);
  assert.equal(c.estado, "pausada");
  assert.equal(c.ocupadaHasta, null);
  await db.update(m.e.conexionesExternas).set({ proximaEn: new Date(0) }).where(m.o.eq(m.e.conexionesExternas.id, hubspotA));
  assert.equal((await m.sinc.sincronizarPendientes()).conexiones, 0);
});

test("quitar borra la clave y deja los leads; reconectar no los duplica", async () => {
  const antes = (await leads(A)).length;
  await m.datos.desconectar(A, hubspotA);
  assert.equal((await conexion(hubspotA)).credenciales, "");
  assert.equal((await m.datos.conexionesDe(A)).length, 0);
  responder = () => paginaHs([hs("1", { firstname: "Laura", lastname: "Gómez", phone: "3001234567" })]);
  const r = await m.datos.conectar(A, DUENA, "hubspot", { token: "pat-na1-nueva" }, true);
  assert.ok(r.ok);
  await m.datos.empezar(A, r.conexionId, false);
  await m.sinc.sincronizar(A, r.conexionId);
  assert.equal((await leads(A)).length, antes);
});

test("reactivar: solo quien se puede, en días hábiles, a su asesor y una sola vez", async () => {
  const db = await m.bd();
  const viejo = new Date(Date.now() - 200 * 86_400_000);
  const base = { empresaId: A, estado: "contactado" as const, creadoEn: viejo, apellidos: "Frío", compania: "x" };
  await db.insert(m.e.candidatos).values([
    { ...base, nombre: "Del asesor", telefono: "3010000001", propietarioId: "u-as" },
    { ...base, nombre: "Sin llamar", telefono: "3010000002", propietarioId: "u-a", noContactar: true },
    { ...base, nombre: "Descartado", telefono: "3010000003", propietarioId: "u-a", estado: "no_calificado" },
    { ...base, nombre: "Sin teléfono", email: "x@y.co", propietarioId: "u-a" },
    { ...base, empresaId: B, nombre: "De otra", telefono: "3010000004", propietarioId: "u-b" },
  ]);
  const f = { dias: 90, de: "todos" as const };
  const lista = await m.react.leadsFrios(A, f, 50);
  const nombres = lista.filas.map((x) => x.nombre);
  assert.ok(nombres.includes("Del asesor Frío"));
  assert.ok(!nombres.some((n) => /Sin llamar|Descartado|Sin teléfono|De otra/.test(n)));
  assert.equal((await m.react.conteoFrios(A, "todos"))[90], lista.total);
  assert.deepEqual((await m.react.leadsFrios(A, f, 50, "u-as")).filas.map((x) => x.propietarioId), ["u-as"]);
  await assert.rejects(() => m.react.reactivar(A, DUENA, { ...f, cuantos: 50, porDia: 5, autoriza: false }));
  const r = await m.react.reactivar(A, DUENA, { ...f, cuantos: 50, porDia: 1, autoriza: true });
  assert.equal(r.tareas, lista.total);
  const { sePuedeLlamar } = await import("./habiles");
  const nuevas = (await db.select().from(m.e.tareas).where(m.o.eq(m.e.tareas.empresaId, A))).filter((t) => t.asunto.startsWith("Reactivar"));
  assert.ok(nuevas.every((t) => t.tipo === "llamada" && sePuedeLlamar(t.fechaVencimiento!)));
  assert.equal((await m.react.reactivar(A, DUENA, { ...f, cuantos: 50, porDia: 1, autoriza: true })).tareas, 0);
});

// --- Claude (MCP) -------------------------------------------------------------------------------------------------------------
const REGRESO = "https://claude.ai/api/mcp/auth_callback";
const b64 = (x: Buffer) => x.toString("base64url");
const cliente = () => m.oauth.registrarCliente({ client_name: "Claude", redirect_uris: [REGRESO] }).client_id as string;
async function pedirCodigo(u: typeof DUENA | typeof ASESOR | typeof LECTOR, escribir: boolean) {
  const client_id = cliente();
  const verificador = b64(randomBytes(32));
  const q = { client_id, redirect_uri: REGRESO, response_type: "code", code_challenge_method: "S256", code_challenge: b64(createHash("sha256").update(verificador).digest()), state: "xyz" };
  const code = await m.oauth.permitir(u, m.oauth.leerPedido(q), escribir);
  return { q, form: { grant_type: "authorization_code", client_id, code, redirect_uri: REGRESO, code_verifier: verificador } };
}
const canjear = (f: Record<string, string>) => m.oauth.canjear(new URLSearchParams(f)) as Promise<{ access_token: string; refresh_token: string; scope: string }>;
const sesion = async (t: string) => (await m.oauth.sesionDelToken(`Bearer ${t}`))!;
const llamar = async (t: string, name: string, args: unknown = {}) => {
  const r = (await m.servidor.atender({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, await sesion(t))) as { result?: { isError?: boolean; content: { text: string }[] }; error?: unknown };
  return { ...r, texto: r.result?.content[0]?.text ?? "" };
};

test("OAuth: solo vuelve a Claude, con PKCE, y cada código sirve una vez", async () => {
  assert.throws(() => m.oauth.registrarCliente({ redirect_uris: ["https://malo.example/cb"] }));
  const { q, form } = await pedirCodigo(DUENA, true);
  assert.throws(() => m.oauth.leerPedido({ ...q, redirect_uri: "https://malo.example/cb" }));
  assert.throws(() => m.oauth.leerPedido({ ...q, code_challenge_method: "plain" }));
  assert.throws(() => m.oauth.leerPedido({ ...q, resource: "https://otro.example/mcp" }));
  assert.throws(() => m.oauth.leerPedido({ ...q, client_id: `${q.client_id}x` }));
  await assert.rejects(() => canjear({ ...form, code_verifier: "otro" }));
  const t = await canjear(form);
  assert.equal((await sesion(t.access_token)).usuario.id, "u-a");
  assert.equal(await m.oauth.sesionDelToken(`Bearer ${t.refresh_token}`), null, "el de renovar no entra");
  await assert.rejects(() => canjear(form), "código repetido");
  assert.equal(await m.oauth.sesionDelToken(`Bearer ${t.access_token}`), null, "y corta el acceso entero");
});

test("OAuth: renovar cambia el token, y usar uno viejo corta el acceso", async () => {
  const { form } = await pedirCodigo(DUENA, true);
  const uno = await canjear(form);
  const renovar = (r: string) => canjear({ grant_type: "refresh_token", client_id: form.client_id, refresh_token: r });
  const dos = await renovar(uno.refresh_token);
  assert.ok(await m.oauth.sesionDelToken(`Bearer ${dos.access_token}`));
  const db = await m.bd();
  await db.update(m.e.mcpTokens).set({ usadoEn: new Date(Date.now() - 120_000) }).where(m.o.isNotNull(m.e.mcpTokens.usadoEn));
  await assert.rejects(() => renovar(uno.refresh_token));
  assert.equal(await m.oauth.sesionDelToken(`Bearer ${dos.access_token}`), null);
});

test("MCP: cada persona ve lo suyo, y escribir hay que permitirlo", async () => {
  const duena = (await canjear((await pedirCodigo(DUENA, true)).form)).access_token;
  const sinEscribir = (await canjear((await pedirCodigo(DUENA, false)).form)).access_token;
  const asesor = (await canjear((await pedirCodigo(ASESOR, true)).form)).access_token;
  const lector = await canjear((await pedirCodigo(LECTOR, true)).form);
  assert.equal(lector.scope, "leer", "el rol de lectura no escribe aunque lo marque");

  const herramientas = async (t: string) => ((await m.servidor.atender({ jsonrpc: "2.0", id: 1, method: "tools/list" }, await sesion(t))) as { result: { tools: { name: string }[] } }).result.tools.map((x) => x.name);
  assert.ok((await herramientas(duena)).includes("crear_lead"));
  assert.ok(!(await herramientas(sinEscribir)).includes("crear_lead"));
  assert.ok((await llamar(sinEscribir, "crear_lead", { nombre: "No", telefono: "3000000000" })).error);

  const todos = JSON.parse((await llamar(duena, "buscar_leads", { limite: 50 })).texto) as { leads: { id: string; nombre: string }[] };
  assert.ok(!todos.leads.some((l) => /De B|De otra/.test(l.nombre)), "nada de otra empresa");
  const mios = JSON.parse((await llamar(asesor, "buscar_leads", { limite: 50 })).texto) as { leads: { id: string }[] };
  assert.ok(mios.leads.length >= 1 && mios.leads.length < todos.leads.length);
  const ajeno = todos.leads.find((l) => !mios.leads.some((x) => x.id === l.id))!;
  assert.ok((await llamar(asesor, "ver_lead", { id: ajeno.id })).result!.isError);
  assert.ok((await llamar(asesor, "actualizar_lead", { id: ajeno.id, estado: "nuevo" })).result!.isError);

  for (const [n, a] of [["resumen_del_dia", {}], ["agenda", {}], ["resultados_por_canal", {}], ["leads_para_reactivar", {}], ["buscar_leads", { llegaron_desde: "2020-01-01", texto: "laura" }], ["ver_lead", { id: ajeno.id }]] as const) {
    const r = await llamar(duena, n, a);
    assert.ok(!r.result?.isError, `${n}: ${r.texto}`);
  }
  const creado = JSON.parse((await llamar(duena, "crear_lead", { nombre: "Desde Claude", telefono: "3017776655" })).texto) as { id: string };
  const tarea = await llamar(duena, "crear_tarea", { lead_id: creado.id, asunto: "Llamar" });
  assert.ok(!tarea.result!.isError, tarea.texto);
  const manana = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const cita = { lead_id: creado.id, asunto: "Visita", inicio: `${manana}T10:00` };
  assert.ok(!(await llamar(duena, "agendar_cita", cita)).result!.isError);
  assert.ok((await llamar(duena, "agendar_cita", cita)).result!.isError, "choca con la anterior");
  assert.ok((await llamar(duena, "agendar_cita", { ...cita, inicio: "2020-01-01T10:00" })).result!.isError);
  const act = JSON.parse((await llamar(duena, "actualizar_lead", { id: creado.id, no_contactar: true, agregar_nota: "Pidió no más llamadas" })).texto) as { lead: { no_contactar: boolean } };
  assert.equal(act.lead.no_contactar, true);

  assert.ok((await m.acc.accesosDe(DUENA)).some((a) => a.de === "Asesor"), "la dueña ve los del equipo");
  assert.ok((await m.acc.accesosDe(ASESOR)).every((a) => a.de === null));
  assert.ok((await m.acc.accesosDe(DUENA)).some((a) => a.usos > 0));

  const db = await m.bd();
  await db.update(m.e.usuarios).set({ activo: false }).where(m.o.eq(m.e.usuarios.id, "u-as"));
  assert.equal(await m.oauth.sesionDelToken(`Bearer ${asesor}`), null, "desactivado: pierde el acceso al instante");
  await db.update(m.e.usuarios).set({ activo: true }).where(m.o.eq(m.e.usuarios.id, "u-as"));
});

test("MCP por HTTP: sin permiso dice dónde pedirlo; con permiso inicia", async () => {
  const url = "http://localhost:3000/api/mcp";
  const cuerpo = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  const sin = await m.mcpRuta.POST(new Request(url, { method: "POST", body: cuerpo }));
  assert.equal(sin.status, 401);
  assert.match(sin.headers.get("www-authenticate") ?? "", /resource_metadata="/);
  const t = await canjear((await pedirCodigo(DUENA, false)).form);
  const h = { authorization: `Bearer ${t.access_token}`, "content-type": "application/json" };
  const r = (await (await m.mcpRuta.POST(new Request(url, { method: "POST", body: cuerpo, headers: h }))).json()) as { result: { protocolVersion: string } };
  assert.equal(r.result.protocolVersion, "2025-06-18");
  assert.equal((await m.mcpRuta.POST(new Request(url, { method: "POST", body: cuerpo, headers: { ...h, origin: "https://malo.example" } }))).status, 403);
  assert.equal((await m.mcpRuta.POST(new Request(url, { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) }))).status, 202);
});

// --- Facebook -----------------------------------------------------------------------------------------------------------------
const aviso = (leadgen: string, pagina: string) => JSON.stringify({ object: "page", entry: [{ id: pagina, time: 1, changes: [{ field: "leadgen", value: { leadgen_id: leadgen, page_id: pagina, form_id: "77", ad_id: "88" } }] }] });
const firmado = (cuerpo: string, secreto = "secreto-app-prueba") => new Request("http://localhost:3000/api/facebook/webhook", { method: "POST", body: cuerpo, headers: { "x-hub-signature-256": `sha256=${createHmac("sha256", secreto).update(cuerpo).digest("hex")}` } });
const graph = (url: URL): Respuesta => {
  if (url.pathname.endsWith("/subscribed_apps")) return { cuerpo: { success: true } };
  if (/\/(5\d{8})$/.test(url.pathname)) return { cuerpo: { id: "x", created_time: "2026-12-20T10:00:00+0000", ad_id: "88", field_data: [{ name: "full_name", values: ["Marta Rojas"] }, { name: "phone_number", values: ["+573021112233"] }] } };
  if (url.pathname.endsWith("/88")) return { cuerpo: { name: "Anuncio 1", adset: { id: "9", name: "Conjunto" }, campaign: { id: "10", name: "Torre Norte" } } };
  return { status: 400, cuerpo: { error: { code: 100 } } };
};

test("Facebook: una sola página se enciende sola, y no se le quita a quien ya la tiene", async () => {
  responder = graph;
  const pagina = { id: "700", nombre: "Aurora", token: "tok-pagina" };
  const r = await m.fb.guardarPaginas(A, "u-a", [pagina]);
  assert.deepEqual(r, { guardadas: 1, ocupadas: 0, encendida: "Aurora" });
  assert.ok(pedidos.every((p) => p.url.hostname === "graph.facebook.com" && !p.url.search.includes("tok-pagina")), "el token no va en la dirección");
  assert.deepEqual(await m.fb.guardarPaginas(B, "u-b", [pagina]), { guardadas: 0, ocupadas: 1, encendida: null });
  assert.equal((await m.fb.paginasDe(B)).length, 0);
  assert.ok((await m.fb.paginasDe(A))[0]!.activa);
  // Volver a conectar la propia no la apaga.
  await m.fb.guardarPaginas(A, "u-a", [pagina, { id: "701", nombre: "Otra página", token: "t2" }]);
  const mias = await m.fb.paginasDe(A);
  assert.deepEqual(mias.map((p) => [p.nombre, p.activa]), [["Aurora", true], ["Otra página", false]]);
  await assert.rejects(() => m.fb.encender(B, mias[1]!.id));
});

test("Facebook: el aviso firmado crea el lead una vez, con su campaña; uno sin firma no", async () => {
  responder = graph;
  assert.equal((await m.webhook.POST(firmado(aviso("500000001", "700"), "otro-secreto"))).status, 401);
  const ids = await m.fb.anotarAviso(JSON.parse(aviso("500000001", "700")));
  assert.deepEqual(ids, ["500000001"]);
  assert.deepEqual(await m.fb.anotarAviso(JSON.parse(aviso("500000001", "700"))), [], "Meta repite avisos");
  assert.deepEqual(await m.fb.anotarAviso(JSON.parse(aviso("500000002", "999"))), [], "página desconocida");
  assert.deepEqual(await m.fb.anotarAviso(JSON.parse(aviso("500000003", "701"))), [], "página apagada");
  assert.deepEqual(await m.fb.procesarLeads(ids), { listos: 1, pendientes: 0 });
  assert.deepEqual(await m.fb.procesarLeads(ids), { listos: 0, pendientes: 0 });
  const marta = (await leads(A)).filter((l) => l.nombre === "Marta");
  assert.equal(marta.length, 1);
  assert.equal(marta[0]!.apellidos, "Rojas");
  assert.ok(marta[0]!.canalId, "queda en su canal");
  const db = await m.bd();
  const [toque] = await db.select().from(m.e.toquesLead).where(m.o.eq(m.e.toquesLead.candidatoId, marta[0]!.id));
  assert.match(JSON.stringify(toque), /Torre Norte/);
  const [prueba] = await db.select().from(m.e.eventosQuiz).where(m.o.eq(m.e.eventosQuiz.candidatoId, marta[0]!.id));
  assert.equal(prueba!.tipo, "facebook");
});

test("Facebook: si falla, espera y reintenta; si el permiso se cayó, lo dice", async () => {
  await m.fb.anotarAviso(JSON.parse(aviso("500000009", "700")));
  responder = () => ({ status: 400, cuerpo: { error: { code: 190 } } });
  assert.deepEqual(await m.fb.procesarLeads(), { listos: 0, pendientes: 1 });
  assert.match((await m.fb.paginasDe(A))[0]!.ultimoError ?? "", /Vuelve a conectarla/);
  assert.deepEqual(await m.fb.procesarLeads(), { listos: 0, pendientes: 0 }, "todavía no le toca");
  responder = graph;
  await m.fb.guardarPaginas(A, "u-a", [{ id: "700", nombre: "Aurora", token: "tok-nuevo" }]);
  await m.fb.reintentarYa(A);
  assert.equal((await m.fb.procesarLeads()).listos, 1);
  assert.equal((await m.fb.paginasDe(A))[0]!.ultimoError, null);
});

test("Facebook: el regreso solo sirve a quien empezó, por diez minutos", () => {
  const { estado, secreto } = m.estado.nuevoEstado("u-a");
  assert.ok(m.estado.estadoValido(estado, secreto, "u-a"));
  assert.ok(!m.estado.estadoValido(estado, secreto, "u-b"));
  assert.ok(!m.estado.estadoValido(estado, "otro", "u-a"));
  assert.ok(!m.estado.estadoValido(estado, secreto, "u-a", Date.now() + 11 * 60_000));
  const q = (t: string) => m.webhook.GET(new Request(`http://localhost:3000/x?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=123`));
  assert.equal(q("verificar-prueba-0123456789").status, 200);
  assert.equal(q("malo").status, 403);
});
