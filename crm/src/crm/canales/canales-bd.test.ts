import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before, beforeEach } from "node:test";

// Canales con base de datos: de dónde queda cada lead, que una empresa no vea ni use lo de otra, y la señal que vuelve a Meta.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-canales-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
process.env.AUTH_SECRET = "secreto-de-prueba-0123456789abcdef";
delete process.env.DATABASE_URL;

const A = "a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1";
const B = "b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2";
/** Quien marca la casilla del aviso de privacidad. */
const YO = { usuarioId: "u", nombre: "Dueña" };
const TOKEN = "EAAB" + "k".repeat(70);

async function cargar() {
  const [{ bd }, e, repo, conexion, eventos, match, guardar, { conEmpresa }, o, datos, portal, informe, ini, enlace] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/esquema"),
    import("../servidor/repositorio"),
    import("../meta/conexion"),
    import("../meta/eventos"),
    import("../quiz/match"),
    import("../catalogo/guardar"),
    import("@/db/contexto"),
    import("drizzle-orm"),
    import("./datos"),
    import("./portal"),
    import("./informe"),
    import("../servidor/inicializar"),
    import("../../app/r/[codigo]/route"),
  ]);
  return { bd, e, repo, conexion, eventos, match, guardar, conEmpresa, o, datos, portal, informe, ini, enlace };
}
let m: Awaited<ReturnType<typeof cargar>>;
let slugA = "";
let slugB = "";
let enviados: Record<string, unknown>[] = [];
let responde: { status: number; cuerpo: unknown };
const BIEN = { status: 200, cuerpo: { events_received: 1, fbtrace_id: "T" } };
const CAIDA = { status: 500, cuerpo: { error: { message: "temporal", code: 2 } } };
const fetchOriginal = globalThis.fetch;

before(async () => {
  m = await cargar();
  const db = await m.bd();
  await db.insert(m.e.empresas).values([{ id: A, nombre: "Aurora" }, { id: B, nombre: "Otra" }]);
  await db.insert(m.e.usuarios).values([
    { id: "u-a", empresaId: A, name: "Dueña", email: "a@prueba.example", rol: "admin", emailVerified: true },
    { id: "u-b", empresaId: B, name: "Otro", email: "b@prueba.example", rol: "admin", emailVerified: true },
  ]);
  await m.ini.inicializarOrganizacion("u-a", A, "Aurora");
  await m.ini.inicializarOrganizacion("u-b", B, "Otra");
  slugA = await m.guardar.asegurarSlugCatalogo(A, "Aurora");
  slugB = await m.guardar.asegurarSlugCatalogo(B, "Otra");
  assert.ok((await m.conexion.guardarConexion(A, { pixelId: "1234567890123456", token: TOKEN, codigoPrueba: "", confirma: YO })).ok);
  globalThis.fetch = (async (url: unknown, init?: { body?: string }) => {
    if (!String(url).startsWith("https://graph.facebook.com/")) return fetchOriginal(url as never, init as never);
    enviados.push(...JSON.parse(String(init?.body)).data);
    return new Response(JSON.stringify(responde.cuerpo), { status: responde.status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
});
beforeEach(() => {
  enviados = [];
  responde = BIEN;
  m.eventos.olvidarSinConexion();
});
after(() => {
  globalThis.fetch = fetchOriginal;
  rmSync(carpeta, { recursive: true, force: true });
});

let ip = 10;
const persona = (telefono: string) => ({ nombre: "Laura Díaz", telefono, autoriza: true, texto_autorizacion: "Autorizo el tratamiento de mis datos personales." });
const llega = async (slug: string, telefono: string, extra: Record<string, unknown> = {}, conClave = false, canal?: string) => {
  const r = await m.match.leadExterno(slug, { ...persona(telefono), pagina: "https://aurora.co/", ...extra }, `190.0.0.${ip++}`, conClave, "Mozilla/5.0 Prueba", canal);
  assert.equal(r.status, 200, JSON.stringify(r));
  return leadDe(slug === slugA ? A : B, telefono);
};
const leadDe = async (empresaId: string, telefono: string) => {
  const db = await m.bd();
  const filas = await db.select().from(m.e.candidatos).where(m.o.and(m.o.eq(m.e.candidatos.empresaId, empresaId), m.o.like(m.e.candidatos.telefono, `%${telefono.slice(-4)}`)));
  assert.equal(filas.length, 1);
  return filas[0]!;
};
const nombreCanal = async (id: string | null) => (id ? (await (await m.bd()).select().from(m.e.canales).where(m.o.eq(m.e.canales.id, id)))[0]?.nombre : null);
const canalPropio = async (empresaId: string, nombre: string, whatsapp: string | null = null) =>
  (await (await m.bd()).insert(m.e.canales).values({ empresaId, nombre, tipo: "presencial", whatsapp }).returning())[0]!;
const enviosDe = async (candidatoId: string, evento: string) =>
  (await m.bd()).select().from(m.e.metaEnvios).where(m.o.and(m.o.eq(m.e.metaEnvios.candidatoId, candidatoId), m.o.eq(m.e.metaEnvios.evento, evento)));

const ANUNCIO = { utm_source: "fb", utm_medium: "paid", utm_campaign: "Lanzamiento", utm_term: "Bogotá 30-45", utm_content: "Video sala", campaign_id: "120210000000001", fbclid: "IwAR-x" };

test("un anuncio de Meta deja el lead con su canal, campaña, conjunto y anuncio, y Meta recibe el Lead", async () => {
  const l = await llega(slugA, "3125550001", { ...ANUNCIO, event_id: "ev-1" });
  assert.equal(await nombreCanal(l.canalId), "Meta Ads (Facebook e Instagram)");
  assert.deepEqual([l.campana, l.conjunto, l.anuncio], ["Lanzamiento", "Bogotá 30-45", "Video sala"]);
  assert.ok(l.canalMotivo);
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0]!.action_source, "website");
  assert.equal(enviados[0]!.event_id, "ev-1");
  assert.equal((enviados[0]!.user_data as Record<string, unknown>).client_ip_address?.toString().startsWith("190."), true);
  assert.ok(!JSON.stringify(l.atribucion).includes("190.0."), "la IP no se guarda");
});

test("si vuelve por otro lado, conserva su primer canal y queda la segunda llegada", async () => {
  const l = await llega(slugA, "3125550001", { utm_source: "metrocuadrado" });
  assert.equal(l.campana, "Lanzamiento");
  const toques = await m.datos.toquesDe(A, l.id);
  assert.deepEqual(toques.map((t) => t.canal), ["Meta Ads (Facebook e Instagram)", "Metrocuadrado"]);
  assert.deepEqual(await m.datos.toquesDe(B, l.id), [], "otra empresa no ve sus llegadas");
});

test("sin ninguna señal queda «Sin identificar»: no se inventa un canal", async () => {
  const l = await llega(slugA, "3125550002");
  assert.equal(l.canalId, null);
  assert.ok(l.canalMotivo);
});

test("el código de un canal propio manda, y el de otra empresa no sirve", async () => {
  const valla = await canalPropio(A, "Valla calle 80");
  const ajeno = await canalPropio(B, "Feria de B");
  assert.equal((await llega(slugA, "3125550003", { mc: valla.codigo })).canalId, valla.id);
  assert.equal((await llega(slugA, "3125550004", { mc: ajeno.codigo })).canalId, null);
  assert.equal((await llega(slugA, "3125550005", {}, true, valla.codigo)).canalId, valla.id, "webhook con ?canal=");
});

test("un formulario instantáneo por webhook: lead_id sin prefijo y evento del CRM, no «website»", async () => {
  const l = await llega(slugA, "3125550006", { leadgen_id: "l:123456789012345", campaign_name: "Formulario IG", ad_id: "ag:999" }, true);
  assert.equal(l.campana, "Formulario IG");
  const ev = enviados[0]!;
  assert.equal(ev.action_source, "system_generated");
  assert.equal((ev.user_data as Record<string, unknown>).lead_id, 123456789012345);
  assert.equal((ev.custom_data as Record<string, unknown>).event_source, "crm");
  assert.equal((ev.user_data as Record<string, unknown>).client_ip_address, undefined, "la IP de Zapier no es la de la persona");
});

test("un aviso de portal entra con su canal y NO va a Meta hasta que la persona llene un formulario", async () => {
  const texto = "Nombre: Ana Ruiz\nTeléfono: 312 555 0007\nInmueble: Apto en Cedritos\nhttps://www.metrocuadrado.com/inmueble/1";
  const r = await m.portal.avisoPorCorreo(slugA, { de: "Metrocuadrado <avisos@metrocuadrado.com>", asunto: "Nuevo interesado", texto });
  assert.ok(r.ok, JSON.stringify(r));
  const l = await leadDe(A, "3125550007");
  assert.equal(await nombreCanal(l.canalId), "Metrocuadrado");
  await m.eventos.enviarEventoDeLead(A, l.id, "Schedule");
  assert.equal(enviados.length, 0);
  await llega(slugA, "3125550007", { utm_source: "ig" });
  await m.eventos.enviarEventoDeLead(A, l.id, "Schedule");
  assert.deepEqual(enviados.map((x) => x.event_name), ["Schedule"]);
  const otro = await m.portal.avisoPorCorreo(slugA, { de: "banco@ejemplo.com", asunto: "Extracto", texto: "Tel: 3125550099" });
  assert.equal(otro.ok, false, "el resto del buzón no entra al CRM");
});

test("si Meta falla, el aviso se reintenta con la hora original y no se duplica", async () => {
  responde = CAIDA;
  const l = await llega(slugA, "3125550008", ANUNCIO);
  let [e] = await enviosDe(l.id, "Lead");
  assert.equal(e!.estado, "error");
  assert.ok(e!.proximoIntentoEn);
  assert.equal((await m.eventos.reintentarPendientes()).enviados, 0, "todavía no le toca");
  const hora = enviados[0]!.event_time;
  enviados = [];
  responde = BIEN;
  const luego = new Date(Date.now() + 6 * 60_000);
  const [uno, dos] = await Promise.all([m.eventos.reintentarPendientes({ ahora: luego }), m.eventos.reintentarPendientes({ ahora: luego })]);
  assert.equal(uno.enviados + dos.enviados, 1, "dos crones a la vez lo mandan una sola vez");
  assert.equal(enviados[0]!.event_time, hora);
  [e] = await enviosDe(l.id, "Lead");
  assert.equal(e!.estado, "ok");
  assert.equal(e!.proximoIntentoEn, null);
  assert.equal((await enviosDe(l.id, "Lead")).length, 1);
});

test("un token vencido no se reintenta solo: vuelve a la cola al guardar uno nuevo; a los 7 días se deja", async () => {
  responde = { status: 400, cuerpo: { error: { message: "vencido", code: 190 } } };
  const l = await llega(slugA, "3125550009", ANUNCIO);
  assert.equal((await enviosDe(l.id, "Lead"))[0]!.proximoIntentoEn, null);
  await m.eventos.reactivarFallidos(B);
  assert.equal((await enviosDe(l.id, "Lead"))[0]!.proximoIntentoEn, null, "lo de otra empresa no se toca");
  await m.eventos.reactivarFallidos(A);
  assert.ok((await enviosDe(l.id, "Lead"))[0]!.proximoIntentoEn);
  enviados = [];
  responde = BIEN;
  await m.eventos.reintentarPendientes({ ahora: new Date(Date.now() + 8 * 24 * 3_600_000) });
  assert.equal(enviados.length, 0);
  assert.equal((await enviosDe(l.id, "Lead"))[0]!.proximoIntentoEn, null);
});

test("una cita del contacto de un lead convertido también le cuenta a Meta como Schedule", async () => {
  const l = await llega(slugA, "3125550010", ANUNCIO);
  const db = await m.bd();
  const [c] = await db.insert(m.e.contactos).values({ empresaId: A, nombre: "Laura", apellidos: "Díaz" }).returning();
  await db.update(m.e.candidatos).set({ convertido: true, contactoConvertidoId: c!.id }).where(m.o.eq(m.e.candidatos.id, l.id));
  enviados = [];
  await m.conEmpresa(A, () => m.repo.crear("eventos", { asunto: "Visita", inicio: new Date(), fin: new Date(Date.now() + 3_600_000), quienObjeto: "contactos", quienId: c!.id }, "u-a"));
  for (let i = 0; i < 40 && !enviados.length; i++) await new Promise((r) => setTimeout(r, 25));
  assert.deepEqual(enviados.map((x) => x.event_name), ["Schedule"]);
});

test("el informe cuenta por canal y campaña, reparte la inversión por días y no mezcla empresas", async () => {
  await llega(slugB, "3125550011", { ...ANUNCIO, utm_campaign: "Campaña de B" });
  const db = await m.bd();
  const [meta] = await db.select().from(m.e.canales).where(m.o.and(m.o.eq(m.e.canales.empresaId, A), m.o.eq(m.e.canales.clave, "meta_ads")));
  const hace = (d: number) => new Date(Date.now() - d * 24 * 3_600_000).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  // 20 días de inversión que terminan hoy: en el informe de 7 días caen 7.
  await db.insert(m.e.gastosCanal).values({ empresaId: A, canalId: meta!.id, campana: "Lanzamiento", desde: hace(19), hasta: hace(0), valor: 2_000_000 });
  const gratis = await leadDe(A, "3125550003");
  await db.insert(m.e.eventos).values({ empresaId: A, asunto: "Visita", inicio: new Date(), fin: new Date(), quienObjeto: "candidatos", quienId: gratis.id });
  const i = await m.conEmpresa(A, () => m.informe.informeDeCanales(7));
  assert.equal(i.total.leads, 10);
  assert.equal(i.sinIdentificar, 2);
  assert.equal(i.total.gasto, 700_000);
  const f = i.porCanal.find((c) => c.canalId === meta!.id)!;
  assert.equal(f.citas, 1);
  assert.equal(i.total.citas, 2, "una cita vino de otro canal, sin inversión");
  assert.equal(i.costoPorCita, 700_000, "solo cuentan las citas de los canales pagados");
  const camp = i.campanas.find((c) => c.nivel === "campana" && c.campana === "Lanzamiento")!;
  assert.equal(camp.leads, 4);
  assert.equal(camp.gasto, 700_000);
  assert.ok(i.campanas.some((c) => c.nivel === "anuncio" && c.anuncio === "Video sala"));
  assert.ok(!JSON.stringify(i).includes("Campaña de B"));
});

test("los leads de antes de Canales se ubican una vez, con su fecha, y lo dudoso queda sin canal", async () => {
  const C = "c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3";
  const db = await m.bd();
  await db.insert(m.e.empresas).values({ id: C, nombre: "Vieja" });
  const antes = new Date("2026-11-02T15:00:00Z");
  const base = { empresaId: C, apellidos: "X", compania: "", creadoEn: antes };
  await db.insert(m.e.candidatos).values([
    { ...base, nombre: "Pauta", origen: "formulario_empresa", atribucion: { ...ANUNCIO } },
    { ...base, nombre: "Referido", origen: "boca_a_boca" },
    { ...base, nombre: "Duda", origen: "web" },
  ]);
  await m.datos.asegurarCanalesBase(C);
  await m.datos.asegurarCanalesBase(C);
  const filas = await db.select().from(m.e.candidatos).where(m.o.eq(m.e.candidatos.empresaId, C));
  const de = (n: string) => filas.find((f) => f.nombre === n)!;
  assert.equal(await nombreCanal(de("Pauta").canalId), "Meta Ads (Facebook e Instagram)");
  assert.equal(await nombreCanal(de("Referido").canalId), "Referidos");
  assert.equal(de("Duda").canalId, null);
  const toques = await m.datos.toquesDe(C, de("Pauta").id);
  assert.deepEqual(toques.map((t) => t.creadoEn.toISOString()), [antes.toISOString()]);
});

test("elegir el canal a mano: queda dicho, y no se acepta el de otra empresa", async () => {
  const ajeno = await canalPropio(B, "Otro de B");
  const propio = await canalPropio(A, "Referido de Carlos");
  await m.conEmpresa(A, async () => {
    const id = await m.repo.crear("candidatos", { nombre: "Eva", apellidos: "Mora", telefono: "3125550012", canalId: propio.id }, "u-a");
    const l = await leadDe(A, "3125550012");
    assert.equal(l.canalMotivo, "Lo eligió alguien del equipo.");
    assert.ok(id);
    await assert.rejects(m.repo.crear("candidatos", { nombre: "X", apellidos: "Y", telefono: "3125550013", canalId: ajeno.id }, "u-a"));
  });
});

test("el enlace corto abre el WhatsApp del canal, cuenta personas y no robots, y apagado no lleva a ningún lado", async () => {
  const c = await canalPropio(A, "Volante", "573125551001");
  const abrir = (agente: string) => m.enlace.GET(new Request(`https://x.co/r/${c.codigo}`, { headers: { "user-agent": agente } }), { params: Promise.resolve({ codigo: c.codigo }) });
  const r = await abrir("Mozilla/5.0 (iPhone)");
  assert.equal(r.status, 302);
  assert.ok(r.headers.get("location")!.startsWith("https://wa.me/573125551001?text="));
  assert.ok(decodeURIComponent(r.headers.get("location")!).includes(`Ref. ${c.codigo}`));
  await abrir("Mozilla/5.0 (Android)");
  await abrir("WhatsApp/2.23");
  const db = await m.bd();
  assert.deepEqual((await db.select().from(m.e.clicsCanal).where(m.o.eq(m.e.clicsCanal.canalId, c.id))).map((x) => x.total), [2]);
  await db.update(m.e.canales).set({ activo: false }).where(m.o.eq(m.e.canales.id, c.id));
  assert.equal((await abrir("Mozilla/5.0")).status, 404);
});
