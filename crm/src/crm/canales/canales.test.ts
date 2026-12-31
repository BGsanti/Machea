import assert from "node:assert/strict";
import test from "node:test";
import { limpiarAtribucion, type Atribucion } from "../meta/tipos";
import { leerAviso } from "./aviso";
import { clasificar, claveDeOrigen, codigoEnTexto } from "./clasificar";
import { conCodigo, numeroWhatsapp, urlWhatsapp } from "./enlaces";
import { CANALES_CONOCIDOS } from "./tipos";

const c = (a: Atribucion, propios?: string[]) => clasificar(a, propios).clave;

test("pauta de Meta: se reconoce el anuncio con su campaña, conjunto, anuncio e ids", () => {
  const r = clasificar({ utm_source: "ig", utm_medium: "paid", utm_campaign: "Suba Park enero", utm_term: "Bogotá 28-45", utm_content: "Video piscina", campaign_id: "120210000000000001", adset_id: "120210000000000002", ad_id: "120210000000000003", fbclid: "abc" });
  assert.equal(r.clave, "meta_ads");
  assert.deepEqual([r.campana, r.conjunto, r.anuncio], ["Suba Park enero", "Bogotá 28-45", "Video piscina"]);
  assert.deepEqual([r.campanaId, r.conjuntoId, r.anuncioId], ["120210000000000001", "120210000000000002", "120210000000000003"]);
  assert.match(r.motivo, /Suba Park enero/);
  assert.equal(c({ utm_source: "fb", campaign_id: "120210000000000001" }), "meta_ads", "con el id de campaña basta");
  assert.equal(c({ lead_id: "1234567890123456", campaign_name: "X" }), "meta_ads", "formulario instantáneo");
  assert.equal(c({ ctwa_clid: "xyz" }), "meta_ads", "anuncio que abre WhatsApp");
});

test("no se adivina: un fbclid solo no dice que sea pauta, y sin señales el canal queda vacío", () => {
  assert.equal(c({ fbclid: "abc" }), "facebook_instagram");
  assert.equal(c({ fbclid: "abc", referente: "https://l.facebook.com/" }), "facebook_instagram");
  assert.equal(c({}), null);
  assert.equal(c({ referente: "https://www.machea.co/crm/c/x" }, ["machea.co"]), null, "venir de una página propia no dice nada");
  assert.equal(c({ referente: "no es una url" }), null);
});

test("portales, buscadores, redes y otros sitios", () => {
  assert.equal(c({ utm_source: "Metrocuadrado" }), "metrocuadrado");
  assert.equal(c({ referente: "https://www.metrocuadrado.com/inmueble/1" }), "metrocuadrado");
  assert.equal(c({ referente: "https://www.fincaraiz.com.co/x" }), "fincaraiz");
  assert.equal(c({ referente: "https://www.google.com/" }), "google");
  assert.equal(c({ referente: "https://mail.google.com/" }), "correo");
  assert.equal(c({ referente: "https://www.google.com/", gclid: "x" }), "google_ads");
  assert.equal(c({ utm_source: "google", utm_medium: "cpc" }), "google_ads");
  assert.equal(c({ utm_source: "tiktok", utm_medium: "paid" }), "tiktok_ads");
  assert.equal(c({ referente: "https://www.elblog.co/nota" }), "otros_sitios");
  assert.equal(c({ referente: "https://falsometrocuadrado.com/" }), "otros_sitios", "un dominio parecido no es el portal");
  assert.equal(c({ utm_source: "mailchimp", utm_medium: "email" }), "correo");
});

test("el código del canal manda sobre todo, y uno mal escrito no se usa", () => {
  assert.equal(clasificar({ mc: "a1b2c3d4", utm_source: "ig" }).codigo, "a1b2c3d4");
  assert.equal(clasificar({ mc: "../x" }).codigo, null);
  assert.equal(codigoEnTexto("Hola, quiero más información. (Ref. a1b2c3d4)"), "a1b2c3d4");
  assert.equal(codigoEnTexto("mi ref. proyecto"), null);
  assert.equal(codigoEnTexto(null), null);
});

test("atribución: un parámetro que la plataforma no llenó no se guarda como si fuera el nombre", () => {
  const a = limpiarAtribucion({ utm_campaign: "{{campaign.name}}", campaign_id: 120210000000000, utm_source: " ig ", raro: "x", fbclid: "\u0000" });
  assert.deepEqual(a, { campaign_id: "120210000000000", utm_source: "ig" });
});

test("aviso de un portal: saca a la persona del correo", () => {
  const a = leerAviso({ de: "Metrocuadrado <notificaciones@metrocuadrado.com>", asunto: "Nuevo contacto", texto: "Hola,\nTienes un nuevo interesado.\n\nNombre: Laura Marcela Ríos\nTeléfono: 310 555 0101\nCorreo electrónico: laura@correo.co\nInmueble: Apartamento Suba Park\nMensaje: ¿Está disponible?" });
  assert.deepEqual(a, { nombre: "Laura Marcela Ríos", telefono: "+57 310 555 0101", correo: "laura@correo.co", interes: "Apartamento Suba Park", mensaje: "¿Está disponible?", clave: "metrocuadrado" });
  const html = leerAviso({ de: "x@fincaraiz.com.co", texto: "<html><head><style>a{}</style></head><body><table><tr><td>Nombre</td></tr><tr><td>Pedro Gil</td></tr><tr><td>Celular:</td><td>+57 3125550102</td></tr></table><p>contacto@fincaraiz.com.co</p></body></html>" });
  assert.equal(html.nombre, "Pedro Gil");
  assert.equal(html.telefono, "+57 312 555 0102");
  assert.equal(html.correo, null, "el correo del portal no es el de la persona");
  assert.equal(html.clave, "fincaraiz");
  const junto = leerAviso({ texto: "Nombre: Ana Ruiz Teléfono: 3005550103 Correo: ana@x.co" });
  assert.deepEqual([junto.nombre, junto.telefono, junto.correo], ["Ana Ruiz", "+57 300 555 0103", "ana@x.co"]);
  const nada = leerAviso({ texto: "Código 31055501012345 sin datos" });
  assert.equal(nada.telefono, null, "un número más largo no es un celular");
  assert.equal(nada.clave, null);
});

test("enlaces: el código se agrega sin dañar el enlace", () => {
  assert.equal(conCodigo("https://x.co/a?b=1#c", "a1b2c3d4"), "https://x.co/a?b=1&mc=a1b2c3d4#c");
  assert.equal(conCodigo("https://x.co/a", "a1b2c3d4"), "https://x.co/a?mc=a1b2c3d4");
  assert.equal(numeroWhatsapp("310 555 0101"), "573105550101");
  assert.equal(numeroWhatsapp("123"), null);
  const u = new URL(urlWhatsapp("573105550101", null, "a1b2c3d4"));
  assert.equal(codigoEnTexto(u.searchParams.get("text")), "a1b2c3d4", "el mensaje que sale es el que luego se reconoce");
});

test("catálogo: claves únicas y cada fuente lleva a un solo canal", () => {
  assert.equal(new Set(CANALES_CONOCIDOS.map((x) => x.clave)).size, CANALES_CONOCIDOS.length);
  const fuentes = CANALES_CONOCIDOS.flatMap((x) => x.fuentes ?? []);
  assert.equal(new Set(fuentes).size, fuentes.length);
  assert.equal(claveDeOrigen("camila")?.clave, "llamada");
  assert.equal(claveDeOrigen("whatsapp")?.clave, "whatsapp");
  assert.equal(claveDeOrigen("web"), null, "«web» no dice por cuál canal");
});
