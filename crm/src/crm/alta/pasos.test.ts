import assert from "node:assert/strict";
import test from "node:test";
import { altaInicial, conParteDeLaEmpresa, conPaso, conReintentoDeAgentes, esEstado, esPaso, formatoNumeroCo, leerAlta, normalizarNumeroCo, resumenAlta } from "./pasos";

const AHORA = new Date("2026-12-22T15:00:00Z");

test("el alta inicial deja a la empresa con su número y su WhatsApp, y a Machea con lo suyo", () => {
  const a = altaInicial(AHORA, "pedidos");
  assert.equal(a.agentes?.estado, "pendiente");
  assert.equal(a.numero?.estado, "cliente");
  assert.equal(a.whatsapp?.estado, "cliente");
  assert.equal(a.plantillas?.estado, "pendiente");
});

test("si no se pudieron pedir los agentes, queda en error con el motivo", () => {
  const a = altaInicial(AHORA, "fallaron");
  assert.equal(a.agentes?.estado, "error");
  assert.ok(a.agentes?.nota);
});

test("leer descarta lo que no tiene forma válida", () => {
  assert.deepEqual(leerAlta(null), {});
  assert.deepEqual(leerAlta({}), {});
  assert.deepEqual(leerAlta({ alta: "x" }), {});
  const a = leerAlta({ alta: { agentes: { estado: "listo", en: "2026-12-22T15:00:00Z" }, numero: { estado: "inventado", en: "x" }, whatsapp: { estado: "cliente" }, otro: { estado: "listo", en: "x" } } });
  assert.deepEqual(Object.keys(a), ["agentes"]);
});

test("el resumen cuenta los listos y señala lo que le toca a la empresa", () => {
  const a = conPaso(altaInicial(AHORA, "pedidos"), "agentes", "listo", AHORA);
  const r = resumenAlta(a);
  assert.equal(r.listos, 1);
  assert.equal(r.porcentaje, 25);
  assert.equal(r.completa, false);
  assert.equal(r.siguiente, "numero");
});

test("sin nada que le toque a la empresa, el siguiente es el primero sin terminar", () => {
  let a = altaInicial(AHORA, "pedidos");
  a = conPaso(a, "numero", "listo", AHORA);
  a = conPaso(a, "whatsapp", "revision", AHORA);
  assert.equal(resumenAlta(a).siguiente, "agentes");
});

test("completa solo cuando los cuatro pasos están listos; sin alta no está completa", () => {
  assert.equal(resumenAlta({}).completa, false);
  assert.equal(resumenAlta({}).siguiente, null);
  let a = altaInicial(AHORA, "pedidos");
  for (const p of ["agentes", "numero", "whatsapp", "plantillas"] as const) a = conPaso(a, p, "listo", AHORA);
  const r = resumenAlta(a);
  assert.equal(r.completa, true);
  assert.equal(r.porcentaje, 100);
  assert.equal(r.siguiente, null);
});

test("conPaso no toca los otros pasos y conserva el número escrito", () => {
  let a = altaInicial(AHORA, "pedidos");
  a = conParteDeLaEmpresa(a, "numero", AHORA, "+573001234567")!;
  const b = conPaso(a, "numero", "listo", AHORA);
  assert.equal(b.numero?.valor, "+573001234567");
  assert.equal(b.whatsapp?.estado, "cliente");
});

test("la empresa solo puede avisar de lo que le toca, y pasa a revisión, nunca a listo", () => {
  const a = altaInicial(AHORA, "pedidos");
  assert.equal(conParteDeLaEmpresa(a, "agentes", AHORA), null, "los agentes son de Machea");
  assert.equal(conParteDeLaEmpresa(a, "plantillas", AHORA), null);
  const b = conParteDeLaEmpresa(a, "whatsapp", AHORA)!;
  assert.equal(b.whatsapp?.estado, "revision");
  assert.equal(conParteDeLaEmpresa(b, "whatsapp", AHORA), null, "ya está en revisión");
  const listo = conPaso(a, "whatsapp", "listo", AHORA);
  assert.equal(conParteDeLaEmpresa(listo, "whatsapp", AHORA), null, "no puede deshacer uno terminado");
});

test("tras un error, la empresa puede volver a intentar su parte", () => {
  const a = conPaso(altaInicial(AHORA, "pedidos"), "numero", "error", AHORA, "No contestó la llamada");
  assert.equal(conParteDeLaEmpresa(a, "numero", AHORA, "+573001234567")?.numero?.estado, "revision");
});

test("los agentes solo se vuelven a pedir si fallaron y pasó un rato", () => {
  const a = altaInicial(AHORA, "pedidos");
  assert.equal(conReintentoDeAgentes(a, AHORA), null, "todavía en preparación");
  const fallo = conPaso(a, "agentes", "error", AHORA, "No se pudo crear el agente de texto.");
  assert.equal(conReintentoDeAgentes(fallo, new Date(AHORA.getTime() + 60_000)), null, "muy pronto");
  const otra = conReintentoDeAgentes(fallo, new Date(AHORA.getTime() + 11 * 60_000));
  assert.equal(otra?.agentes?.estado, "pendiente");
  assert.equal(otra?.agentes?.nota, undefined);
  assert.equal(otra?.numero?.estado, "cliente", "no toca los otros pasos");
  assert.ok(conReintentoDeAgentes(conPaso(a, "agentes", "error", new Date(0)), AHORA), "si el pedido no salió, enseguida");
});

test("números de Colombia: celulares y fijos, con o sin +57", () => {
  assert.equal(normalizarNumeroCo("300 123 4567"), "+573001234567");
  assert.equal(normalizarNumeroCo("+57 300-123-4567"), "+573001234567");
  assert.equal(normalizarNumeroCo("573001234567"), "+573001234567");
  assert.equal(normalizarNumeroCo("(601) 234 5678"), "+576012345678");
  assert.equal(normalizarNumeroCo("1234567"), null);
  assert.equal(normalizarNumeroCo("200 123 4567"), null);
  assert.equal(normalizarNumeroCo("+1 415 555 0132"), null);
  assert.equal(normalizarNumeroCo(""), null);
  assert.equal(formatoNumeroCo("+573001234567"), "+57 300 123 4567");
});

test("esPaso y esEstado rechazan lo que no existe", () => {
  assert.equal(esPaso("numero"), true);
  assert.equal(esPaso("otro"), false);
  assert.equal(esEstado("revision"), true);
  assert.equal(esEstado(3), false);
});
