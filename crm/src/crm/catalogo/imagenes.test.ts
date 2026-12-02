import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { ErrorImagen, LIMITE_BYTES_IMAGEN, procesarImagen, tipoDeImagen } from "./imagenes";

const png = (ancho: number, alto: number) => sharp({ create: { width: ancho, height: alto, channels: 4, background: { r: 200, g: 60, b: 40, alpha: 0.5 } } }).png().toBuffer();
const jpgConExif = (ancho: number, alto: number) =>
  sharp({ create: { width: ancho, height: alto, channels: 3, background: "#336699" } })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Copyright: "secreto", Artist: "dueño" } } })
    .toBuffer();

test("el tipo se reconoce por los bytes, no por el nombre", async () => {
  assert.equal(tipoDeImagen(new Uint8Array(await png(4, 4))), "png");
  assert.equal(tipoDeImagen(new Uint8Array(await jpgConExif(4, 4))), "jpeg");
  assert.equal(tipoDeImagen(new Uint8Array(await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).webp().toBuffer())), "webp");
  assert.equal(tipoDeImagen(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), null);
  assert.equal(tipoDeImagen(new TextEncoder().encode("GIF89a")), null);
});

test("una foto grande se reduce, se vuelve WEBP y pierde sus metadatos", async () => {
  const r = await procesarImagen(new Uint8Array(await jpgConExif(3000, 2000)), { maxLado: 1600 });
  assert.equal(r.tipo, "image/webp");
  assert.equal(r.ancho, 1600);
  assert.equal(r.alto, 1067);
  assert.equal(r.bytes, r.datos.byteLength);
  const meta = await sharp(r.datos).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.exif, undefined, "sin EXIF (ubicación, autor…)");
});

test("una imagen pequeña no se agranda y conserva la transparencia (logos)", async () => {
  const r = await procesarImagen(new Uint8Array(await png(300, 120)), { maxLado: 600 });
  assert.equal(r.ancho, 300);
  assert.equal(r.alto, 120);
  assert.equal((await sharp(r.datos).metadata()).hasAlpha, true);
});

test("lo que no es una imagen aceptada se rechaza con un mensaje claro", async () => {
  await assert.rejects(procesarImagen(new TextEncoder().encode("<svg></svg>"), { maxLado: 600 }), (e: unknown) => e instanceof ErrorImagen && /JPG|PNG|WEBP/.test(e.message));
  await assert.rejects(procesarImagen(new Uint8Array(0), { maxLado: 600 }), ErrorImagen);
  await assert.rejects(procesarImagen(new Uint8Array(LIMITE_BYTES_IMAGEN + 1), { maxLado: 600 }), (e: unknown) => e instanceof ErrorImagen && /8 MB/.test(e.message));
  const corrupto = new Uint8Array(await png(10, 10)).slice(0, 40);
  await assert.rejects(procesarImagen(corrupto, { maxLado: 600 }), ErrorImagen, "un PNG cortado");
});
