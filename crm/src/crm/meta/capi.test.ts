import assert from "node:assert/strict";
import test from "node:test";
process.env.AUTH_SECRET = "secreto-de-prueba-0123456789abcdef";
import { cifrar, descifrar } from "./cifrado";
import { crearPixelEnCuenta, datosDeUsuario, enviarEventos, esCodigoPrueba, esPixelId, esTokenMeta, eventoParaMeta, sha256, telefonoParaMeta, type Fetch } from "./capi";
import { limpiarAtribucion } from "./tipos";
import { scriptDeCaptacion } from "../quiz/captacion";

// Meta: hash de datos personales, forma del evento, envío, errores explicados y cifrado del token.

const respuesta = (ok: boolean, cuerpo: unknown, status = ok ? 200 : 400): ReturnType<Fetch> => Promise.resolve({ ok, status, json: async () => cuerpo });

test("teléfono: solo dígitos con 57 delante; lo que no parece teléfono no se manda", () => {
  assert.equal(telefonoParaMeta("310 123 4567"), "573101234567");
  assert.equal(telefonoParaMeta("+57 (310) 123-4567"), "573101234567");
  assert.equal(telefonoParaMeta("0057 3101234567"), "573101234567");
  assert.equal(telefonoParaMeta("123"), null);
  assert.equal(telefonoParaMeta(null), null);
});

test("user_data: todo con SHA-256 y normalizado; fbp/fbc, IP y agente sin hash; lo que falta no se manda", () => {
  const d = datosDeUsuario({ telefono: "310 123 4567", correo: "  Ana.Perez@Correo.COM ", nombre: "María José", apellidos: "Pérez Gómez", ciudad: "Bogotá D.C.", idExterno: "abc", fbp: "fb.1.1798000000.123456", fbc: "fb.1.1798000000.AbC-dEf", ip: "1.2.3.4", agente: "Mozilla" });
  assert.deepEqual(d.ph, [sha256("573101234567")]);
  assert.deepEqual(d.em, [sha256("ana.perez@correo.com")]);
  assert.deepEqual(d.fn, [sha256("maria")]);
  assert.deepEqual(d.ln, [sha256("perez")]);
  assert.deepEqual(d.ct, [sha256("bogotadc")]);
  assert.deepEqual(d.country, [sha256("co")]);
  assert.deepEqual(d.external_id, [sha256("abc")]);
  assert.equal(d.fbp, "fb.1.1798000000.123456");
  assert.equal(d.fbc, "fb.1.1798000000.AbC-dEf");
  assert.equal(d.client_ip_address, "1.2.3.4");
  const vacio = datosDeUsuario({ telefono: "x", correo: "no-es-correo", fbp: "basura", fbc: "basura" });
  assert.equal(vacio.ph, undefined);
  assert.equal(vacio.em, undefined);
  assert.equal(vacio.fbp, undefined, "una cookie con formato raro no se manda");
  assert.equal(vacio.fbc, undefined);
  assert.equal(JSON.stringify(d).includes("573101234567"), false, "el teléfono nunca va en claro");
  assert.equal(JSON.stringify(d).includes("ana.perez"), false, "el correo nunca va en claro");
});

test("evento: sin URL de la página no es «website»; con valor lleva moneda; el tiempo nunca pasa de 7 días atrás ni del futuro", () => {
  const ahora = new Date("2026-12-24T12:00:00Z");
  const web = eventoParaMeta({ nombre: "Lead", eventId: "e1", momento: ahora, accion: "website", url: "https://sitio.co/contacto", usuario: {} }, ahora);
  assert.equal(web.action_source, "website");
  assert.equal(web.event_source_url, "https://sitio.co/contacto");
  const sinUrl = eventoParaMeta({ nombre: "Lead", eventId: "e1", momento: ahora, accion: "website", usuario: {} }, ahora);
  assert.equal(sinUrl.action_source, "system_generated", "Meta exige la URL con «website»");
  assert.equal(sinUrl.event_source_url, undefined);
  const compra = eventoParaMeta({ nombre: "Purchase", eventId: "e2", momento: ahora, accion: "system_generated", usuario: {}, valor: 350_000_000 }, ahora);
  assert.deepEqual(compra.custom_data, { value: 350_000_000, currency: "COP" });
  const viejo = eventoParaMeta({ nombre: "Lead", eventId: "e3", momento: new Date("2026-11-01T00:00:00Z"), accion: "system_generated", usuario: {} }, ahora);
  assert.ok((viejo.event_time as number) >= Math.floor(ahora.getTime() / 1000) - 7 * 24 * 3600, "un lead viejo no hace fallar el lote");
  const futuro = eventoParaMeta({ nombre: "Lead", eventId: "e4", momento: new Date("2027-01-01T00:00:00Z"), accion: "system_generated", usuario: {} }, ahora);
  assert.equal(futuro.event_time, Math.floor(ahora.getTime() / 1000));
});

test("enviar: va a /{píxel}/events con el token y el código de prueba; el token no aparece en ningún error", async () => {
  const visto: { url?: string; cuerpo?: Record<string, unknown> } = {};
  const http: Fetch = (url, init) => {
    visto.url = url;
    visto.cuerpo = JSON.parse(init.body);
    return respuesta(true, { events_received: 1, fbtrace_id: "AbC123" });
  };
  const ok = await enviarEventos({ pixelId: "1234567890123456", token: "EAABtokenSECRETO", eventos: [{ event_name: "Lead" }], codigoPrueba: "TEST123", http });
  assert.deepEqual(ok, { ok: true, recibidos: 1, trazaId: "AbC123" });
  assert.ok(visto.url!.startsWith("https://graph.facebook.com/v"));
  assert.ok(visto.url!.includes("/1234567890123456/events?access_token=EAABtokenSECRETO"));
  assert.equal(visto.cuerpo!.test_event_code, "TEST123");

  const vencido = await enviarEventos({ pixelId: "1", token: "EAABtokenSECRETO", eventos: [], http: () => respuesta(false, { error: { code: 190, message: "Error validating access token EAABtokenSECRETO", fbtrace_id: "T" } }) });
  assert.equal(vencido.ok, false);
  assert.equal(vencido.codigo, 190);
  assert.match(vencido.error!, /token venció/);
  const sinPixel = await enviarEventos({ pixelId: "1", token: "t", eventos: [], http: () => respuesta(false, { error: { code: 100, message: "Unsupported post request" } }) });
  assert.match(sinPixel.error!, /no encontró ese píxel/);
  const raro = await enviarEventos({ pixelId: "1", token: "EAABtokenSECRETO", eventos: [], http: () => respuesta(false, { error: { code: 9999, message: "fallo con access_token=EAABtokenSECRETO&x=1" } }) });
  assert.equal(raro.error!.includes("EAABtokenSECRETO"), false, "el token se oculta aunque Meta lo repita");
  const caido = await enviarEventos({ pixelId: "1", token: "t", eventos: [], http: () => Promise.reject(new Error("ECONNRESET")) });
  assert.deepEqual(caido, { ok: false, error: "No se pudo conectar con Meta." });
  const lento = await enviarEventos({ pixelId: "1", token: "t", eventos: [], http: () => Promise.reject(Object.assign(new Error("t"), { name: "TimeoutError" })) });
  assert.match(lento.error!, /tardó demasiado/);
});

test("crear el píxel: POST a la cuenta publicitaria; valida el id de la cuenta y no deja salir el token", async () => {
  let url = "";
  let cuerpo = "";
  const bien = await crearPixelEnCuenta({ cuentaPublicitariaId: "act_123456789", token: "EAAB", nombre: "Constructora Aurora", http: (u, i) => ((url = u), (cuerpo = i.body), respuesta(true, { id: "9988776655443322" })) });
  assert.deepEqual(bien, { ok: true, pixelId: "9988776655443322" });
  assert.ok(url.includes("/act_123456789/adspixels?access_token=EAAB"));
  assert.equal(JSON.parse(cuerpo).name, "Constructora Aurora");
  assert.equal((await crearPixelEnCuenta({ cuentaPublicitariaId: "no-es", token: "t", nombre: "x" })).ok, false);
  const sinPermiso = await crearPixelEnCuenta({ cuentaPublicitariaId: "123456", token: "t", nombre: "x", http: () => respuesta(false, { error: { code: 200, message: "permission" } }) });
  assert.equal(sinPermiso.ok, false);
});

test("validaciones: píxel, token y código de prueba", () => {
  assert.ok(esPixelId("1234567890123456"));
  assert.ok(!esPixelId("12345"));
  assert.ok(!esPixelId("abc1234567890123"));
  assert.ok(esTokenMeta("EAAB" + "x".repeat(60)));
  assert.ok(!esTokenMeta("corto"));
  assert.ok(!esTokenMeta("EAAB " + "x".repeat(60)), "con espacios no es un token");
  assert.ok(esCodigoPrueba("TEST12345"));
  assert.ok(esCodigoPrueba("test12345"));
  assert.ok(!esCodigoPrueba("12345"));
});

test("cifrado: ida y vuelta, distinto cada vez, y un token alterado no se lee", () => {
  const t = "EAAB" + "z".repeat(80);
  const a = cifrar(t);
  const b = cifrar(t);
  assert.notEqual(a, b);
  assert.equal(a.includes(t.slice(0, 20)), false, "no queda legible");
  assert.equal(descifrar(a), t);
  const partes = a.split(".");
  partes[3] = Buffer.from("otro").toString("base64url");
  assert.throws(() => descifrar(partes.join(".")));
  assert.throws(() => descifrar("basura"));
});

test("atribución: solo campos conocidos, en texto corto y sin caracteres de control", () => {
  const a = limpiarAtribucion({ utm_source: "facebook", utm_campaign: "x".repeat(900), fbclid: "IwAR1", pagina: "https://s.co/a\nb", sorpresa: "no", fbp: 5, event_id: " abc " });
  assert.equal(a.utm_source, "facebook");
  assert.equal(a.utm_campaign!.length, 200);
  assert.equal(a.pagina, "https://s.co/ab");
  assert.equal((a as Record<string, unknown>).sorpresa, undefined);
  assert.equal(a.fbp, undefined, "un número no es una cookie");
  assert.equal(a.event_id, "abc");
  assert.deepEqual(limpiarAtribucion(null), {});
  assert.deepEqual(limpiarAtribucion("texto"), {});
});

test("script: con píxel carga Meta, guarda la atribución y manda el id del evento; sin píxel no toca a Meta", () => {
  const con = scriptDeCaptacion({ urlDestino: "https://www.machea.co/crm/api/captar/aurora", empresa: "Aurora", pixel: "1234567890123456" });
  assert.ok(con.includes('"pixel":"1234567890123456"'));
  assert.ok(con.includes("connect.facebook.net/en_US/fbevents.js"));
  assert.ok(con.includes("trackSingle"));
  assert.ok(con.includes("eventID"));
  assert.ok(con.includes("machea_atrib_") && con.includes('V.leer("v1")'));
  assert.ok(con.includes("_fbp") && con.includes("_fbc"));
  new Function(con); // el script es JavaScript válido
  const sin = scriptDeCaptacion({ urlDestino: "https://www.machea.co/crm/api/captar/aurora", empresa: "Aurora" });
  assert.ok(sin.includes('"pixel":""'));
  new Function(sin);
  const hostil = scriptDeCaptacion({ urlDestino: "https://x.co/a", empresa: "Aurora", pixel: '1"});alert(1);//' });
  assert.ok(hostil.includes('"pixel":""'), "un píxel que no son solo dígitos no entra al script");
});

test("navegador: un toque en WhatsApp o teléfono es Contact, y ver un proyecto es ViewContent", async () => {
  const { JS_VISITA } = await import("../canales/visita");
  const eventos: unknown[][] = [];
  const guardado: Record<string, string> = { machea_meta_1234567890123456: "si" };
  let tocar: (e: unknown) => void = () => undefined;
  const w: Record<string, unknown> = { location: { search: "", origin: "https://a.co", pathname: "/" }, localStorage: { getItem: (k: string) => guardado[k] ?? null, setItem: (k: string, v: string) => void (guardado[k] = v) }, fbq: (...a: unknown[]) => eventos.push(a) };
  const d = { cookie: "", referrer: "", addEventListener: (_: string, f: (e: unknown) => void) => (tocar = f) };
  new Function("window", "document", JS_VISITA)(w, d);
  const v = w.MacheaVisita as import("../canales/visita").MacheaVisita;
  v.pixel("1234567890123456");
  v.vio("1234567890123456", "suba-park", "Suba Park");
  const enlace = (href: string) => ({ target: { closest: () => ({ getAttribute: () => href }) } });
  tocar(enlace("https://otra.co/wa.me/"));
  assert.deepEqual(eventos.map((e) => e[2] ?? e[0]), ["init", "PageView", "ViewContent"]);
  tocar(enlace("https://wa.me/573001112233"));
  tocar(enlace("tel:+573001112233"));
  assert.deepEqual(eventos.slice(3).map((e) => e[2]), ["Contact"], "dos toques seguidos cuentan uno");
});
