import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before, beforeEach } from "node:test";

// Meta con base de datos: la conexión de cada empresa, los avisos de cada paso del lead y que NUNCA rompan lo que se estaba haciendo.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-meta-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
process.env.AUTH_SECRET = "secreto-de-prueba-0123456789abcdef";
delete process.env.DATABASE_URL;

const A = "a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1";
const B = "b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2";
const PIXEL = "1234567890123456";
const TOKEN = "EAAB" + "k".repeat(70);

type Modulos = {
  bd: typeof import("@/db/cliente").bd;
  e: typeof import("@/db/esquema");
  repo: typeof import("../servidor/repositorio");
  conexion: typeof import("./conexion");
  eventos: typeof import("./eventos");
  match: typeof import("../quiz/match");
  conEmpresa: typeof import("@/db/contexto").conEmpresa;
  drizzle: typeof import("drizzle-orm");
};
let m: Modulos;
let slugA = "";
interface Llamada { url: string; cuerpo: { data: Record<string, unknown>[]; test_event_code?: string } }
let llamadas: Llamada[] = [];
let metaResponde: { status: number; cuerpo: unknown } = { status: 200, cuerpo: { events_received: 1, fbtrace_id: "TRAZA" } };
const fetchOriginal = globalThis.fetch;

before(async () => {
  const [{ bd }, e, repo, conexion, eventos, match, guardar, { conEmpresa }, drizzle, { inicializarOrganizacion }] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/esquema"),
    import("../servidor/repositorio"),
    import("./conexion"),
    import("./eventos"),
    import("../quiz/match"),
    import("../catalogo/guardar"),
    import("@/db/contexto"),
    import("drizzle-orm"),
    import("../servidor/inicializar"),
  ]);
  m = { bd, e, repo, conexion, eventos, match, conEmpresa, drizzle };
  const db = await bd();
  await db.insert(e.empresas).values([{ id: A, nombre: "Aurora" }, { id: B, nombre: "Otra" }]);
  await db.insert(e.usuarios).values([
    { id: "u-meta-a", empresaId: A, name: "Dueña", email: "meta-a@prueba.example", rol: "admin", emailVerified: true },
    { id: "u-meta-b", empresaId: B, name: "Otro", email: "meta-b@prueba.example", rol: "admin", emailVerified: true },
  ]);
  await inicializarOrganizacion("u-meta-a", A, "Aurora");
  await inicializarOrganizacion("u-meta-b", B, "Otra");
  slugA = await guardar.asegurarSlugCatalogo(A, "Aurora");
  // Meta de mentira: se anota lo que le llega y se responde lo que cada prueba pida.
  globalThis.fetch = (async (url: unknown, init?: { body?: string }) => {
    if (String(url).startsWith("https://graph.facebook.com/")) {
      llamadas.push({ url: String(url), cuerpo: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify(metaResponde.cuerpo), { status: metaResponde.status, headers: { "content-type": "application/json" } });
    }
    return fetchOriginal(url as never, init as never);
  }) as typeof fetch;
});

beforeEach(() => {
  llamadas = [];
  metaResponde = { status: 200, cuerpo: { events_received: 1, fbtrace_id: "TRAZA" } };
  m.eventos.olvidarSinConexion();
});

after(() => {
  globalThis.fetch = fetchOriginal;
  rmSync(carpeta, { recursive: true, force: true });
});

let ipN = 0;
const ip = () => `10.9.0.${++ipN}`;
let telN = 0;
const tel = () => `31188${String(++telN).padStart(5, "0")}`;
const candidatoPorTel = async (empresaId: string, digitos: string) => {
  const db = await m.bd();
  const [c] = await db.select().from(m.e.candidatos).where(m.drizzle.and(m.drizzle.eq(m.e.candidatos.empresaId, empresaId), m.drizzle.eq(m.e.candidatos.origenExterno, `tel:${digitos}`)));
  return c;
};
const envios = async (empresaId: string) => (await (await m.bd()).select().from(m.e.metaEnvios).where(m.drizzle.eq(m.e.metaEnvios.empresaId, empresaId)));
const pasos = (u: string) => ({ id: u, nombre: u });
void pasos;

test("conexión: valida lo que pega la persona y guarda el token cifrado (nunca en claro ni completo hacia el navegador)", async () => {
  assert.equal((await m.conexion.guardarConexion(A, { pixelId: "abc", token: TOKEN, codigoPrueba: "" })).ok, false);
  assert.equal((await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: "", codigoPrueba: "" })).ok, false, "la primera vez el token es obligatorio");
  assert.equal((await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: "corto", codigoPrueba: "" })).ok, false);
  assert.equal((await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: TOKEN, codigoPrueba: "12345" })).ok, false, "el código de prueba empieza por TEST");
  assert.equal(await m.conexion.conexionVisible(A), null, "nada se guardó con datos malos");

  assert.deepEqual(await m.conexion.guardarConexion(A, { pixelId: ` ${PIXEL.slice(0, 8)} ${PIXEL.slice(8)} `, token: TOKEN, codigoPrueba: "test777" }), { ok: true });
  const db = await m.bd();
  const [fila] = await db.select().from(m.e.metaConexiones).where(m.drizzle.eq(m.e.metaConexiones.empresaId, A));
  assert.equal(fila!.pixelId, PIXEL);
  assert.equal(fila!.codigoPrueba, "TEST777");
  assert.equal(fila!.tokenCifrado.includes(TOKEN.slice(4, 30)), false, "el token no está en claro en la base");
  const v = await m.conexion.conexionVisible(A);
  assert.equal(v!.tokenFinal, "••••kkkk");
  assert.equal(JSON.stringify(v).includes(TOKEN), false);
  assert.equal(await m.conexion.conexionVisible(B), null, "la conexión es de cada empresa");

  // Editar sin escribir el token conserva el que estaba.
  assert.deepEqual(await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: "", codigoPrueba: "" }), { ok: true });
  assert.equal((await m.conexion.conexionParaEnviar(A))!.token, TOKEN);
  assert.equal((await m.conexion.conexionVisible(A))!.codigoPrueba, null);
});

test("probar: sin código de prueba no se envía nada; con código llega a Meta marcado como prueba", async () => {
  const sin = await m.conexion.probarConexion(A);
  assert.equal(sin.ok, false);
  assert.equal(llamadas.length, 0, "sin código de prueba no se ensucian los datos reales");

  await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: "", codigoPrueba: "TEST42" });
  const ok = await m.conexion.probarConexion(A);
  assert.equal(ok.ok, true);
  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0]!.cuerpo.test_event_code, "TEST42");
  assert.ok(llamadas[0]!.url.includes(`/${PIXEL}/events?access_token=`));
  assert.equal((await envios(A)).at(-1)!.estado, "prueba");

  metaResponde = { status: 400, cuerpo: { error: { code: 190, message: "token" } } };
  const mal = await m.conexion.probarConexion(A);
  assert.equal(mal.ok, false);
  assert.match(mal.ok ? "" : mal.error, /token venció/);
  assert.match((await m.conexion.conexionVisible(A))!.ultimoError ?? "", /token venció/);
  assert.equal((await m.conexion.probarConexion(B)).ok, false, "otra empresa sin conexión no prueba nada");
});

test("lead por el formulario del sitio: Meta recibe UN Lead con el mismo id del píxel, el hash de sus datos y de qué anuncio vino", async () => {
  await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: "", codigoPrueba: "" });
  m.eventos.olvidarSinConexion();
  const n = tel();
  const r = await m.match.leadExterno(
    slugA,
    { nombre: "Ana Pérez", telefono: n, correo: "ana@correo.com", autoriza: "on", pagina: "https://aurora.co/contacto", event_id: "ev-navegador-1", fbp: "fb.1.1798000000.111222333", fbc: "fb.1.1798000000.IwAR-clic", utm_source: "facebook", utm_campaign: "suba-park", fbclid: "IwAR-clic", trampa_desconocida: "x" },
    ip(),
    false,
    "Mozilla/5.0 (prueba)",
  );
  assert.equal(r.status, 200);
  assert.equal(llamadas.length, 1, "un solo aviso a Meta");
  const ev = llamadas[0]!.cuerpo.data[0]!;
  assert.equal(ev.event_name, "Lead");
  assert.equal(ev.event_id, "ev-navegador-1", "el mismo id que el píxel del navegador: Meta no lo cuenta dos veces");
  assert.equal(ev.action_source, "website");
  assert.equal(ev.event_source_url, "https://aurora.co/contacto");
  const ud = ev.user_data as Record<string, unknown>;
  assert.equal(ud.fbp, "fb.1.1798000000.111222333");
  assert.equal(ud.fbc, "fb.1.1798000000.IwAR-clic");
  assert.equal(ud.client_user_agent, "Mozilla/5.0 (prueba)");
  assert.equal((ud.ph as string[])[0]!.length, 64, "el teléfono va con hash");
  assert.equal(JSON.stringify(ev).includes(n), false, "ni el teléfono ni el correo van en claro");
  assert.equal(JSON.stringify(ev).includes("ana@correo.com"), false);
  assert.equal(llamadas[0]!.cuerpo.test_event_code, undefined, "los envíos reales no llevan código de prueba");

  const c = (await candidatoPorTel(A, n))!;
  assert.equal(c.atribucion!.utm_source, "facebook");
  assert.equal(c.atribucion!.utm_campaign, "suba-park");
  assert.equal(c.atribucion!.event_id, "ev-navegador-1");
  assert.equal((c.atribucion as Record<string, string>).trampa_desconocida, undefined, "lo que no se conoce no se guarda");
  assert.equal((await envios(A)).filter((x) => x.candidatoId === c.id)[0]!.estado, "ok");

  // La misma persona llena el formulario otra vez: no es un lead nuevo, no se cuenta otro Lead.
  await m.match.leadExterno(slugA, { nombre: "Ana Pérez", telefono: n, autoriza: "on", event_id: "ev-2" }, ip(), false);
  assert.equal(llamadas.length, 1);
});

test("calificado, caliente, cita y venta: cada paso avisa una vez; una venta puede repetirse", async () => {
  const n = tel();
  await m.match.leadExterno(slugA, { nombre: "Luis Gómez", telefono: n, autoriza: "on" }, ip(), false);
  const c = (await candidatoPorTel(A, n))!;
  llamadas = [];
  const dueno = "u-meta-a";
  const nombres = () => llamadas.map((l) => l.cuerpo.data[0]!.event_name);

  await m.conEmpresa(A, () => m.repo.actualizar("candidatos", c.id, { estado: "contactado" }, dueno));
  assert.deepEqual(nombres(), [], "contactado no es un evento");
  await m.conEmpresa(A, () => m.repo.actualizar("candidatos", c.id, { estado: "calificado" }, dueno));
  assert.deepEqual(nombres(), ["LeadCalificado"]);
  await m.conEmpresa(A, () => m.repo.actualizar("candidatos", c.id, { estado: "no_calificado" }, dueno));
  await m.conEmpresa(A, () => m.repo.actualizar("candidatos", c.id, { estado: "calificado" }, dueno));
  assert.deepEqual(nombres(), ["LeadCalificado"], "no se repite el mismo paso");
  await m.conEmpresa(A, () => m.repo.actualizar("candidatos", c.id, { valoracion: "caliente" }, dueno));
  assert.deepEqual(nombres(), ["LeadCalificado", "LeadCaliente"]);
  const ev1 = llamadas[0]!.cuerpo.data[0]!;
  assert.equal(ev1.action_source, "system_generated");
  assert.equal(ev1.event_id, `leadcalificado-${c.id}`);
  assert.equal(((ev1.user_data as Record<string, unknown>).external_id as string[])[0]!.length, 64);

  await m.conEmpresa(A, () => m.repo.crear("eventos", { asunto: "Visita a Suba Park", inicio: new Date("2027-01-20T15:00:00Z"), fin: new Date("2027-01-20T16:00:00Z"), quienObjeto: "candidatos", quienId: c.id }, dueno));
  assert.deepEqual(nombres().at(-1), "Schedule");
  // Una cita de otra cosa (sin lead) no avisa.
  const antes = llamadas.length;
  await m.conEmpresa(A, () => m.repo.crear("eventos", { asunto: "Reunión interna", inicio: new Date("2027-01-21T15:00:00Z"), fin: new Date("2027-01-21T16:00:00Z") }, dueno));
  assert.equal(llamadas.length, antes);

  // La venta: la oportunidad nacida del lead se gana → Purchase con el valor.
  const db = await m.bd();
  const opId = await m.conEmpresa(A, () => m.repo.crear("oportunidades", { nombre: "Apto 502 Suba Park", fechaCierre: "2027-02-01", etapa: "negociar", importe: 320_000_000 }, dueno));
  await db.update(m.e.candidatos).set({ oportunidadConvertidaId: opId }).where(m.drizzle.eq(m.e.candidatos.id, c.id));
  await m.conEmpresa(A, () => m.repo.actualizar("oportunidades", opId, { etapa: "cerrada_ganada" }, dueno));
  const compra = llamadas.at(-1)!.cuerpo.data[0]!;
  assert.equal(compra.event_name, "Purchase");
  assert.deepEqual(compra.custom_data, { value: 320_000_000, currency: "COP" });
  // El id es de la venta, no del lead: dos ventas de la misma persona no se funden en una en Meta.
  assert.equal(compra.event_id, `purchase-${opId}`);
  const hasta = llamadas.length;
  await m.conEmpresa(A, () => m.repo.actualizar("oportunidades", opId, { etapa: "negociar" }, dueno));
  await m.conEmpresa(A, () => m.repo.actualizar("oportunidades", opId, { etapa: "cerrada_ganada" }, dueno));
  assert.equal(llamadas.length, hasta, "reabrir y volver a ganar la misma venta no la cuenta dos veces");
  const otra = await m.conEmpresa(A, () => m.repo.crear("oportunidades", { nombre: "Parqueadero Suba Park", fechaCierre: "2027-03-01", etapa: "negociar", importe: 25_000_000 }, dueno));
  await db.update(m.e.candidatos).set({ oportunidadConvertidaId: otra }).where(m.drizzle.eq(m.e.candidatos.id, c.id));
  await m.conEmpresa(A, () => m.repo.actualizar("oportunidades", otra, { etapa: "cerrada_ganada" }, dueno));
  assert.equal(llamadas.at(-1)!.cuerpo.data[0]!.event_id, `purchase-${otra}`, "una segunda venta sí se avisa");
});

test("a quien se le llamó en frío no se le avisa a Meta, hasta que él mismo llena un formulario", async () => {
  const dueno = "u-meta-a";
  const db = await m.bd();
  await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: TOKEN, codigoPrueba: "" });
  m.eventos.olvidarSinConexion();
  const calificar = (id: string) => m.conEmpresa(A, () => m.repo.actualizar("candidatos", id, { estado: "calificado" }, dueno));
  const crear = (compania: string, extra: Record<string, unknown>) =>
    m.conEmpresa(A, () => m.repo.crear("candidatos", { apellidos: "(sin contacto)", compania, telefono: `+57${tel()}`, estado: "nuevo", ...extra }, dueno));

  // De la lista en frío de Camila.
  const frio = await crear("Constructora en frío", { origen: "camila" });
  await calificar(frio);
  // De Prospección: la empresa la encontró y la contactó el equipo.
  const prospectado = await crear("Inmobiliaria prospectada", {});
  await db.insert(m.e.prospectos).values({ empresaId: A, nombre: "Inmobiliaria prospectada", clave: "inmobiliaria prospectada", candidatoId: prospectado });
  await calificar(prospectado);
  assert.equal(llamadas.length, 0, "ninguna de las dos dio permiso");

  // La primera después pide una demo en la web: desde ahí sí.
  await m.conEmpresa(A, () => m.repo.actualizar("candidatos", frio, { estado: "contactado" }, dueno));
  await db.insert(m.e.toquesLead).values({ empresaId: A, candidatoId: frio, entrada: "formulario", motivo: "Pidió una demo en la web." });
  await calificar(frio);
  assert.deepEqual(llamadas.map((l) => l.cuerpo.data[0]!.event_name), ["LeadCalificado"]);
});

test("quien no aceptó el aviso de cookies no se le avisa a Meta; si después acepta, sí", async () => {
  llamadas = [];
  const n = tel();
  await m.match.leadExterno(slugA, { nombre: "Nora Ruiz", telefono: n, autoriza: "on", acepta_pixel: "no" }, ip(), false);
  const c = (await candidatoPorTel(A, n))!;
  await m.conEmpresa(A, () => m.repo.actualizar("candidatos", c.id, { estado: "calificado" }, "u-meta-a"));
  assert.equal(llamadas.length, 0, "ni el Lead ni lo que viene después");

  await m.match.leadExterno(slugA, { nombre: "Nora Ruiz", telefono: n, autoriza: "on", acepta_pixel: "si" }, ip(), false);
  await m.conEmpresa(A, () => m.repo.actualizar("candidatos", c.id, { valoracion: "caliente" }, "u-meta-a"));
  assert.deepEqual(llamadas.map((l) => l.cuerpo.data[0]!.event_name), ["LeadCaliente"]);
});

test("demo pedida en machea.co: el CRM guarda de qué anuncio vino y avisa el Lead una vez, solo si aceptó el píxel", async () => {
  const { scriptDelSitio } = await import("./sitio");
  const ingesta = await import("../servidor/ingesta");
  const db = await m.bd();
  assert.equal((await scriptDelSitio()).includes(PIXEL), false, "sin la fuente interna no hay píxel que cargar");
  await db.insert(m.e.empresaFuentes).values({ empresaId: A, tipo: "interna", slug: "machea" });
  const script = await scriptDelSitio();
  assert.ok(script.includes(PIXEL));
  const { JS_VISITA } = await import("../canales/visita");
  assert.doesNotThrow(() => new Function(JS_VISITA + script));

  const usuario = { id: "u-meta-a", nombre: "Dueña", email: "meta-a@prueba.example", rol: "admin" as const, empresaId: A };
  const pedir = async (id: string, digitos: string, atribucion?: Record<string, string>) => {
    await db.insert(m.e.bandejaLeads).values({ empresaId: A, origen: "demo", origenId: id, datos: { telefono_digitos: digitos, nombre: "Laura Ríos", correo: "laura@constructora.example", empresa: "Ríos", ...(atribucion ? { atribucion } : {}) } });
    await ingesta.procesarBandeja(usuario, 50);
    const [c] = await db.select().from(m.e.candidatos).where(m.drizzle.and(m.drizzle.eq(m.e.candidatos.empresaId, A), m.drizzle.eq(m.e.candidatos.origenExterno, `machea:${digitos}`)));
    return c!;
  };
  llamadas = [];
  const visita = { acepta_pixel: "si", event_id: "ev-demo-1", pagina: "https://www.machea.co/", agente: "Mozilla/5.0 (prueba)", utm_source: "facebook", utm_medium: "paid", campaign_id: "120200000000001", fbc: "fb.1.1798000000.clic" };
  const c = await pedir("demo-1", tel(), visita);
  assert.equal(llamadas.length, 1);
  const ev = llamadas[0]!.cuerpo.data[0]!;
  assert.deepEqual([ev.event_name, ev.event_id, ev.action_source], ["Lead", "ev-demo-1", "website"]);
  assert.equal((ev.user_data as Record<string, unknown>).fbc, "fb.1.1798000000.clic");
  assert.equal(c.atribucion!.campaign_id, "120200000000001");
  const toques = await db.select().from(m.e.toquesLead).where(m.drizzle.eq(m.e.toquesLead.candidatoId, c.id));
  assert.deepEqual(toques.map((t) => [t.entrada, t.campanaExternaId]), [["formulario", "120200000000001"]]);

  // La misma fila vuelve a la bandeja: ni otra llegada ni otro Lead.
  await db.update(m.e.bandejaLeads).set({ procesadoEn: null, tomadoEn: null }).where(m.drizzle.eq(m.e.bandejaLeads.origenId, "demo-1"));
  await ingesta.procesarBandeja(usuario, 50);
  assert.equal(llamadas.length, 1);
  assert.equal((await db.select().from(m.e.toquesLead).where(m.drizzle.eq(m.e.toquesLead.candidatoId, c.id))).length, 1);

  // Sin el «sí» (una solicitud vieja, o rechazó el aviso): se guarda el lead, pero Meta no se entera de nada.
  const sin = await pedir("demo-2", tel());
  await m.conEmpresa(A, () => m.repo.actualizar("candidatos", sin.id, { estado: "calificado" }, "u-meta-a"));
  assert.equal(llamadas.length, 1);
});

test("si Meta falla, el lead y los cambios se guardan igual, queda en la bitácora y se reintenta en el siguiente paso", async () => {
  metaResponde = { status: 400, cuerpo: { error: { code: 190, message: "token vencido" } } };
  const n = tel();
  const r = await m.match.leadExterno(slugA, { nombre: "Caro Díaz", telefono: n, autoriza: "on" }, ip(), false);
  assert.equal(r.status, 200, "el lead entró aunque Meta rechazó el aviso");
  const c = (await candidatoPorTel(A, n))!;
  const mios = (await envios(A)).filter((x) => x.candidatoId === c.id);
  assert.equal(mios.length, 1);
  assert.equal(mios[0]!.estado, "error");
  assert.match(mios[0]!.detalle ?? "", /token venció/);
  assert.match((await m.conexion.conexionVisible(A))!.ultimoError ?? "", /token venció/);

  // Ya con el token bueno, un envío fallido no cuenta como enviado: el Lead se puede volver a mandar.
  metaResponde = { status: 200, cuerpo: { events_received: 1 } };
  llamadas = [];
  await m.eventos.enviarEventoDeLead(A, c.id, "Lead");
  assert.equal(llamadas.length, 1);
  assert.equal((await m.conexion.conexionVisible(A))!.ultimoError, null, "un envío bien recibido limpia el error");

  // Sin red: tampoco rompe nada.
  globalThis.fetch = (async () => {
    throw new Error("ECONNRESET");
  }) as typeof fetch;
  try {
    const n2 = tel();
    assert.equal((await m.match.leadExterno(slugA, { nombre: "Sin Red", telefono: n2, autoriza: "on" }, ip(), false)).status, 200);
    assert.ok(await candidatoPorTel(A, n2));
  } finally {
    globalThis.fetch = (async (url: unknown, init?: { body?: string }) => {
      if (String(url).startsWith("https://graph.facebook.com/")) {
        llamadas.push({ url: String(url), cuerpo: JSON.parse(String(init?.body)) });
        return new Response(JSON.stringify(metaResponde.cuerpo), { status: metaResponde.status });
      }
      return fetchOriginal(url as never, init as never);
    }) as typeof fetch;
  }
});

test("cada empresa a lo suyo: sin conexión no se envía nada, y apagarla corta los avisos y el píxel del script", async () => {
  // La empresa B no conectó nada: sus leads y cambios no tocan a Meta.
  llamadas = [];
  const guardar = await import("../catalogo/guardar");
  const slugB = await guardar.asegurarSlugCatalogo(B, "Otra");
  const nb = tel();
  assert.equal((await m.match.leadExterno(slugB, { nombre: "Pedro Ruiz", telefono: nb, autoriza: "on" }, ip(), false)).status, 200);
  const cb = (await candidatoPorTel(B, nb))!;
  await m.conEmpresa(B, () => m.repo.actualizar("candidatos", cb.id, { estado: "calificado" }, "u-meta-b"));
  assert.equal(llamadas.length, 0);

  // Apagar la conexión de A: ya no se avisa y el script deja de cargar el píxel.
  assert.equal(await m.conexion.pixelPublico(A), PIXEL);
  await m.conexion.cambiarActivo(A, false);
  m.eventos.olvidarSinConexion();
  assert.equal(await m.conexion.pixelPublico(A), null);
  const na = tel();
  await m.match.leadExterno(slugA, { nombre: "Nadie Avisa", telefono: na, autoriza: "on" }, ip(), false);
  assert.equal(llamadas.length, 0);
  await m.conexion.cambiarActivo(A, true);

  // Quitar la conexión borra el token.
  await m.conexion.quitarConexion(A);
  assert.equal(await m.conexion.conexionVisible(A), null);
  assert.equal(await m.conexion.conexionParaEnviar(A), null);
});
