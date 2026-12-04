import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { aHex, coloresDeBranding, ErrorMarcaWeb, esIpPrivada, fuenteDeBranding, logoListo, normalizarSitio, permitirConsulta } from "./marca-web";

// «Traer mi marca»: las partes que no necesitan internet. La llamada a Firecrawl se probó a mano con un sitio real.
const DEFECTO = { primario: "#ff6259", secundario: "#1f2e42", acento: "#f5b041" };

test("el sitio se normaliza a https y sin ruta; lo que no es un dominio público se rechaza", () => {
  assert.equal(normalizarSitio("amarilo.com.co"), "https://amarilo.com.co/");
  assert.equal(normalizarSitio(" HTTP://www.Amarilo.com.co/proyectos?x=1#a "), "https://www.amarilo.com.co/");
  for (const malo of ["", "localhost", "http://127.0.0.1/", "https://10.0.0.5", "https://[::1]/", "ftp://a.com", "https://u:p@a.com", "javascript:alert(1)", "https://servidor.local", "a".repeat(400)]) {
    assert.throws(() => normalizarSitio(malo), ErrorMarcaWeb, malo);
  }
});

test("las direcciones internas se reconocen como privadas", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "no-es-ip"]) {
    assert.equal(esIpPrivada(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "172.32.0.1", "2606:4700:4700::1111"]) assert.equal(esIpPrivada(ip), false, ip);
});

test("los colores del sitio se convierten a #rrggbb y lo que falta o se repite queda con el de Machea", () => {
  assert.equal(aHex("#FFC"), "#ffffcc");
  assert.equal(aHex("#AABBCCDD"), "#aabbcc");
  assert.equal(aHex("rgb(255, 201, 0)"), "#ffc900");
  assert.equal(aHex("rgb(300, 0, 0)"), null);
  assert.equal(aHex("rojo"), null);

  // Caso real (Amarilo): el acento llegó igual al principal.
  const real = coloresDeBranding({ colors: { primary: "#FFC900", secondary: "#160B29", accent: "#FFC900", textPrimary: "#160B29" } }, DEFECTO);
  assert.deepEqual(real.colores, { primario: "#ffc900", secundario: "#160b29", acento: DEFECTO.acento });
  assert.equal(real.avisos.length, 1);

  const vacio = coloresDeBranding({}, DEFECTO);
  assert.deepEqual(vacio.colores, DEFECTO);
  assert.equal(vacio.avisos.length, 3);
  assert.deepEqual(coloresDeBranding(null, DEFECTO).colores, DEFECTO);

  const completo = coloresDeBranding({ colors: { primary: "#111111", secondary: "#222222", accent: "#333333" } }, DEFECTO);
  assert.deepEqual(completo.colores, { primario: "#111111", secundario: "#222222", acento: "#333333" });
  assert.deepEqual(completo.avisos, []);
});

test("la tipografía del sitio se toma si está en la lista permitida; una fuente propia o desconocida no", () => {
  // Caso real (Amarilo): Montserrat en el cuerpo y en los títulos.
  const amarilo = { fonts: [{ family: "Montserrat", role: "body" }], typography: { fontFamilies: { primary: "Montserrat", heading: "Montserrat" }, fontStacks: { heading: ["Montserrat", "sans-serif"] } } };
  assert.equal(fuenteDeBranding(amarilo), "Montserrat");
  // La principal no está en la lista pero la de los títulos sí: se usa esa.
  assert.equal(fuenteDeBranding({ typography: { fontFamilies: { primary: "Gotham Pro", heading: "playfair display" } } }), "Playfair Display");
  // Solo en el listado o en una pila.
  assert.equal(fuenteDeBranding({ fonts: [{ family: "Helvetica" }, { family: "Lato" }] }), "Lato");
  assert.equal(fuenteDeBranding({ typography: { fontStacks: { body: ["Roboto", "sans-serif"] } } }), "Roboto");
  // Propia, vacía o con basura: null.
  assert.equal(fuenteDeBranding({ typography: { fontFamilies: { primary: "Gotham Pro" } }, fonts: [{ family: "Sofia Pro" }] }), null);
  for (const raro of [null, undefined, {}, 7, { fonts: "x" }, { typography: { fontStacks: { a: "no es lista" } } }]) assert.equal(fuenteDeBranding(raro), null);
});

test("un logo SVG plano se vuelve imagen; uno con scripts o archivos externos se descarta", async () => {
  const plano = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><rect width="200" height="80" fill="#ffc900"/></svg>');
  const listo = await logoListo(new Uint8Array(plano));
  assert.ok(listo && listo.tipo === "image/webp");
  const meta = await sharp(Buffer.from(listo.datos)).metadata();
  assert.equal(meta.format, "webp");
  assert.ok((meta.width ?? 0) > 0);

  for (const malo of [
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><image href="file:///etc/passwd"/></svg>',
    '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg"/>',
    '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>',
    "no es una imagen",
  ]) {
    assert.equal(await logoListo(new Uint8Array(Buffer.from(malo))), null, malo.slice(0, 40));
  }
});

test("un logo PNG pasa tal cual por el procesador de imágenes", async () => {
  const png = await sharp({ create: { width: 300, height: 100, channels: 4, background: { r: 255, g: 201, b: 0, alpha: 1 } } }).png().toBuffer();
  const listo = await logoListo(new Uint8Array(png));
  assert.ok(listo);
  assert.equal(listo.tipo, "image/webp");
});

test("cada empresa puede consultar 10 veces por hora, y la hora se vence", () => {
  const t0 = 1_000_000;
  for (let i = 0; i < 10; i++) assert.equal(permitirConsulta("empresa-a", t0 + i), true);
  assert.equal(permitirConsulta("empresa-a", t0 + 100), false, "la 11 se frena");
  assert.equal(permitirConsulta("empresa-b", t0 + 100), true, "otra empresa no se afecta");
  assert.equal(permitirConsulta("empresa-a", t0 + 3_600_001 + 9), true, "pasada la hora, vuelve a poder");
});
