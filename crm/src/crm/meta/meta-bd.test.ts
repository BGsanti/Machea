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
/** Quien marca la casilla del aviso de privacidad. */
const YO = { usuarioId: "u", nombre: "Dueña" };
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
  assert.equal((await m.conexion.guardarConexion(A, { pixelId: "abc", token: TOKEN, codigoPrueba: "", confirma: YO })).ok, false);
  assert.equal((await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: "", codigoPrueba: "", confirma: YO })).ok, false, "la primera vez el token es obligatorio");
  assert.equal((await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: "corto", codigoPrueba: "", confirma: YO })).ok, false);
  assert.equal((await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: TOKEN, codigoPrueba: "12345", confirma: YO })).ok, false, "el código de prueba empieza por TEST");
  assert.match(JSON.stringify(await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: TOKEN, codigoPrueba: "" })), /aviso de privacidad/, "sin la casilla no se conecta");
  assert.equal(await m.conexion.conexionVisible(A), null, "nada se guardó con datos malos");

  assert.deepEqual(await m.conexion.guardarConexion(A, { pixelId: ` ${PIXEL.slice(0, 8)} ${PIXEL.slice(8)} `, token: TOKEN, codigoPrueba: "test777", confirma: YO }), { ok: true });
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
  assert.deepEqual(await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: "", codigoPrueba: "", confirma: YO }), { ok: true });
  assert.equal((await m.conexion.conexionParaEnviar(A))!.token, TOKEN);
  assert.equal((await m.conexion.conexionVisible(A))!.codigoPrueba, null);
});

test("probar: sin código de prueba no se envía nada; con código llega a Meta marcado como prueba", async () => {
  const sin = await m.conexion.probarConexion(A);
  assert.equal(sin.ok, false);
  assert.equal(llamadas.length, 0, "sin código de prueba no se ensucian los datos reales");

  await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: "", codigoPrueba: "TEST42", confirma: YO });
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
  await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: "", codigoPrueba: "", confirma: YO });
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
  assert.deepEqual(toques.map((t) => [t.entrada, t.campanaExternaId]), [["demo", "120200000000001"]]);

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

// --- Reglas, permisos y salud ------------------------------------------------------------------------------------------------

const nombres = () => llamadas.map((l) => l.cuerpo.data[0]!.event_name);
const evento = (i = -1) => llamadas.at(i)!.cuerpo.data[0]! as { event_name: string; event_id: string; action_source: string; custom_data?: Record<string, unknown>; user_data: Record<string, unknown> };
const conectar = async () => {
  assert.deepEqual(await m.conexion.guardarConexion(A, { pixelId: PIXEL, token: TOKEN, codigoPrueba: "TEST11", confirma: YO }), { ok: true });
  m.eventos.olvidarSinConexion();
};
const leadNuevo = async (nombre = "Lead Prueba") => {
  const n = tel();
  await m.match.leadExterno(slugA, { nombre, telefono: n, autoriza: "on" }, ip(), false);
  return (await candidatoPorTel(A, n))!;
};
const cambiar = (objeto: string, id: string, d: Record<string, unknown>) => m.conEmpresa(A, () => m.repo.actualizar(objeto, id, d, "u-meta-a"));

test("eventos propios: se crean desde el CRM, salen en su momento con su valor y moneda, se apagan y se borran", async () => {
  await conectar();
  const reglas = await import("./reglas");
  const nueva = { evento: "EnSeguimiento", disparador: "lead_estado", condicion: "en_seguimiento", valorTipo: "fijo", valorFijo: "$ 50.000" };
  assert.deepEqual(await reglas.crearRegla(A, nueva), { ok: true });
  assert.equal((await reglas.crearRegla(A, nueva)).ok, false, "el mismo evento para el mismo momento no se repite");
  for (const malo of [{ evento: "Visita realizada" }, { evento: "Lead" }, { evento: "Visitó" }, { disparador: "lead_nuevo" }, { condicion: "inventado" }, { valorTipo: "importe" }, { valorFijo: "nada" }])
    assert.equal((await reglas.crearRegla(A, { ...nueva, ...malo })).ok, false, JSON.stringify(malo));
  const db = await m.bd();
  await db.update(m.e.configuracion).set({ moneda: "USD" }).where(m.drizzle.eq(m.e.configuracion.empresaId, A));

  const c = await leadNuevo();
  await cambiar("candidatos", c.id, { estado: "en_seguimiento" });
  assert.deepEqual(nombres(), ["Lead", "EnSeguimiento"]);
  assert.deepEqual(evento().custom_data, { value: 50000, currency: "USD" });
  await db.update(m.e.configuracion).set({ moneda: "COP" }).where(m.drizzle.eq(m.e.configuracion.empresaId, A));

  // Apagar una de fábrica y una propia. «Lead» no se puede apagar y las de fábrica no se borran.
  const propia = (await reglas.reglasDe(A)).find((r) => r.evento === "EnSeguimiento")!;
  assert.equal((await reglas.cambiarRegla(A, "lead", { activa: false })).ok, false);
  await reglas.cambiarRegla(A, "calificado", { activa: false });
  await reglas.cambiarRegla(A, propia.id, { activa: false });
  llamadas = [];
  const d = await leadNuevo();
  await cambiar("candidatos", d.id, { estado: "en_seguimiento" });
  await cambiar("candidatos", d.id, { estado: "calificado" });
  assert.deepEqual(nombres(), ["Lead"]);
  await reglas.cambiarRegla(A, "calificado", { activa: true });
  assert.equal((await reglas.cambiarRegla(B, propia.id, { activa: true })).ok, false, "otra empresa no toca esa regla");
  await reglas.borrarRegla(B, propia.id);
  assert.equal((await reglas.reglasDe(A)).length, 6);
  await reglas.borrarRegla(A, propia.id);
  assert.equal((await reglas.reglasDe(A)).length, 5);
});

test("venta: cada oportunidad cuenta una sola vez aunque se reabra", async () => {
  const c = await leadNuevo();
  const opId = await m.conEmpresa(A, () => m.repo.crear("oportunidades", { nombre: "Apto 101", fechaCierre: "2027-02-01", etapa: "negociar", importe: 100 }, "u-meta-a"));
  await (await m.bd()).update(m.e.candidatos).set({ oportunidadConvertidaId: opId }).where(m.drizzle.eq(m.e.candidatos.id, c.id));
  llamadas = [];
  await cambiar("oportunidades", opId, { etapa: "cerrada_ganada" });
  await cambiar("oportunidades", opId, { etapa: "negociar" });
  await cambiar("oportunidades", opId, { etapa: "cerrada_ganada" });
  assert.deepEqual(nombres(), ["Purchase"]);
  assert.equal(evento().event_id, `purchase-${opId}`);
});

test("permiso: lista fría, portales, migrados, los que no quieren contacto y los registrados a mano no van a Meta", async () => {
  const db = await m.bd();
  const crear = async (v: Record<string, unknown>) => {
    const id = await m.conEmpresa(A, () => m.repo.crear("candidatos", { nombre: "X", apellidos: "Y", compania: "Z", telefono: `+57 ${tel()}`, estado: "nuevo", ...v }, "u-meta-a"));
    if (v.migradoDe || v.noContactar) await db.update(m.e.candidatos).set({ migradoDe: (v.migradoDe as string) ?? null, noContactar: Boolean(v.noContactar) }).where(m.drizzle.eq(m.e.candidatos.id, id));
    return id;
  };
  const camila = await crear({ origen: "camila" });
  const general = await crear({ origen: "proyecto_machea" });
  const migrado = await crear({ origen: "otro", migradoDe: "hubspot" });
  const portal = await crear({ origen: "otro" });
  const { registrarToque } = await import("../canales/datos");
  await registrarToque(A, portal, { entrada: "portal" });
  const quieto = await crear({ origen: "formulario_empresa", noContactar: true });
  const aMano = await crear({ origen: "referencia_externa" });
  const todos = [camila, general, migrado, portal, quieto, aMano];
  llamadas = [];
  for (const id of todos) await cambiar("candidatos", id, { estado: "calificado" });
  assert.deepEqual(nombres(), []);
  await m.conexion.cambiarIncluirRegistrados(A, true);
  for (const id of todos) await cambiar("candidatos", id, { valoracion: "caliente" });
  await m.conexion.cambiarIncluirRegistrados(A, false);
  assert.deepEqual(nombres(), ["LeadCaliente"], "con la casilla, solo entra el que registró el equipo");
  // El del portal llenó después un formulario de la empresa: ahí sí autorizó.
  await registrarToque(A, portal, { entrada: "formulario" });
  await cambiar("candidatos", portal, { valoracion: "tibio" });
  await cambiar("candidatos", portal, { valoracion: "caliente" });
  assert.equal(llamadas.length, 2);
});

test("lead de un formulario de Facebook: va el Lead crudo con su lead_id, y si vuelve por otro anuncio se actualiza", async () => {
  const { guardarLead } = await import("../formularios/lead");
  const n = tel();
  const envio = { lead: { nombre: "Eva", apellidos: "Ríos", telefono: `+57${n}`, email: null, compania: null, cargo: null, ciudad: null, interes: null }, digitos: n, respuestas: [] };
  const llegar = (leadId: string) => m.conEmpresa(A, () => guardarLead(A, envio, "Facebook", { entrada: "facebook", atribucion: { lead_id: leadId } }));
  const { candidatoId } = await llegar("123456789012345");
  assert.deepEqual(nombres(), ["Lead"]);
  assert.equal(evento().action_source, "system_generated");
  assert.equal(evento().user_data.lead_id, 123456789012345);
  assert.deepEqual(evento().custom_data, { event_source: "crm", lead_event_source: "Machea" });
  await llegar("543210987654321");
  await cambiar("candidatos", candidatoId, { estado: "calificado" });
  assert.deepEqual(nombres(), ["Lead", "LeadCalificado"]);
  assert.equal(evento().user_data.lead_id, 543210987654321);
});

test("demo de la portada: llega con su anuncio, manda un Lead una sola vez y no cuenta como «caliente»", async () => {
  const { procesarBandeja } = await import("../servidor/ingesta");
  const db = await m.bd();
  const n = tel();
  const datos = { telefono_digitos: n, nombre: "Sara Lozano", correo: "sara@prueba.example", empresa: "Constructora Uno", origen: { pagina: "/", ref: "l.facebook.com", utm_source: "facebook", utm_campaign: "demos", fbclid: "IwDEMO" }, atribucion: { acepta_pixel: "si", event_id: "ev-portada-1", agente: "Mozilla/5.0" } };
  const u = { id: "u-meta-a", empresaId: A } as never;
  const procesar = async (origenId: string) => {
    await db.insert(m.e.bandejaLeads).values({ empresaId: A, origen: "demo", origenId, datos });
    await m.conEmpresa(A, () => procesarBandeja(u));
  };
  await procesar("d1");
  assert.deepEqual(nombres(), ["Lead"]);
  assert.equal(evento().event_id, "ev-portada-1");
  assert.equal(evento().action_source, "website");
  assert.match(String(evento().user_data.fbc), /^fb\.1\.\d+\.IwDEMO$/, "sin la cookie, se arma con el clic");
  await procesar("d2");
  assert.equal(llamadas.length, 1);
  const [l] = await db.select().from(m.e.leadsMachea).where(m.drizzle.eq(m.e.leadsMachea.telefonoDigitos, n));
  const toques = await db.select().from(m.e.toquesLead).where(m.drizzle.and(m.drizzle.eq(m.e.toquesLead.candidatoId, l!.candidatoId), m.drizzle.eq(m.e.toquesLead.entrada, "demo")));
  assert.equal(toques.length, 2, "pidió la demo dos veces: son dos llegadas, pero un solo Lead");
});

test("salud: cuenta por evento, qué datos lleva cada lead y la nota de Meta sin poner el token en la dirección", async () => {
  metaResponde = { status: 500, cuerpo: { error: { code: 2, message: "x" } } };
  await leadNuevo("Falla Uno");
  const { saludDeMeta, calidadSegunMeta } = await import("./salud");
  const s = await saludDeMeta(A);
  const lead = s.eventos.find((e) => e.evento === "Lead")!;
  assert.ok(lead.ok > 3 && lead.enCola >= 1);
  assert.ok(s.datos!.leads > 3 && s.datos!.telefono === 100 && s.datos!.anuncio > 0 && s.datos!.anuncio < 100);
  assert.deepEqual(await saludDeMeta(B), { eventos: [], datos: null });
  // Reintentar solo lo de una empresa.
  metaResponde = { status: 200, cuerpo: { events_received: 1 } };
  const luego = new Date(Date.now() + 3_600_000);
  assert.deepEqual(await m.eventos.reintentarPendientes({ empresaId: B, ahora: luego }), { enviados: 0, fallidos: 0 });
  assert.ok((await m.eventos.reintentarPendientes({ empresaId: A, ahora: luego })).enviados >= 1);

  let url = "";
  const nota = await calidadSegunMeta(A, async (u) => ((url = u), { json: async () => ({ web: [{ event_name: "Lead", event_match_quality: { composite_score: 7.2 } }, { event_name: "PageView" }] }) }));
  assert.deepEqual(nota, { ok: true, eventos: [{ evento: "Lead", nota: 7.2 }, { evento: "PageView", nota: null }] });
  assert.ok(url.includes(`dataset_id=${PIXEL}`) && !url.includes(TOKEN));
  assert.equal((await calidadSegunMeta(A, async () => ({ json: async () => ({ error: { code: 190 } }) }))).ok, false);
});

test("elegir o crear el píxel con Facebook: solo de la lista de la persona, y el permiso se borra al terminar", async () => {
  Object.assign(process.env, { META_APP_ID: "1", META_APP_SECRET: "s", META_PIXEL_CONFIG_ID: "9" });
  const antes = globalThis.fetch;
  globalThis.fetch = (async (u: unknown) => {
    assert.match(String(u), /\/me\/adaccounts\?/);
    return Response.json({ data: [{ id: "act_123456", name: "Aurora Ads", adspixels: { data: [{ id: "7777777777777777", name: "Web" }] } }, { id: "act_999999", name: "Sin píxel" }] });
  }) as typeof fetch;
  try {
    const cuentas = await import("./cuentas");
    const base = { cuentaId: "act_123456", pixelId: "7777777777777777", nombre: "Píxel de Aurora", confirma: YO };
    assert.equal(await cuentas.cuentasParaElegir(B), null);
    assert.equal((await cuentas.conectarElegido(B, base)).ok, false, "sin haber entrado con Facebook");
    await cuentas.guardarPermisoDeCuentas(B, TOKEN);
    assert.equal((await cuentas.cuentasParaElegir(B))!.cuentas.length, 2);
    assert.equal((await cuentas.conectarElegido(B, { ...base, confirma: null })).ok, false);
    assert.equal((await cuentas.conectarElegido(B, { ...base, pixelId: "8888888888888888" })).ok, false, "un píxel ajeno");
    assert.deepEqual(await cuentas.conectarElegido(B, base), { ok: true });
    assert.equal(await m.conexion.pixelPublico(B), "7777777777777777");
    assert.equal(await cuentas.cuentasParaElegir(B), null, "el permiso ya no está guardado");
    await cuentas.guardarPermisoDeCuentas(B, TOKEN);
    let creado = "";
    const r = await cuentas.conectarElegido(B, { ...base, cuentaId: "act_999999", pixelId: null }, async (u, i) => ((creado = `${u} ${i.body}`), { ok: true, status: 200, json: async () => ({ id: "6666666666666666" }) }));
    assert.deepEqual(r, { ok: true });
    assert.ok(creado.includes("/act_999999/adspixels") && creado.includes("Píxel de Aurora"));
    assert.equal(await m.conexion.pixelPublico(B), "6666666666666666");
  } finally {
    globalThis.fetch = antes;
    for (const k of ["META_APP_ID", "META_APP_SECRET", "META_PIXEL_CONFIG_ID"]) delete process.env[k];
  }
});
