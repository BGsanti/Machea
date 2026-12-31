import assert from "node:assert/strict";
import test from "node:test";
import { diaDeCorrer, leerAjustes } from "./ajustes";
import { avanceDocumentos, leerDocumentos, mensajeFaltantes } from "./documentos";

test("sin ajustes guardados: referidos y resumen encendidos, reactivar apagado", () => {
  const a = leerAjustes(null);
  assert.deepEqual([a.referidos.activo, a.resumen.activo, a.resumen.correo, a.reactivar.activo], [true, true, false, false]);
  assert.deepEqual([a.referidos.dias, a.reactivar.dias, a.reactivar.porDia], [7, 90, 10]);
});

test("los valores raros se corrigen y reactivar no se enciende sin la autorización de alguien", () => {
  const a = leerAjustes({ referidos: { activo: false, dias: 9999 }, reactivar: { activo: true, dias: 3, porDia: 500 } });
  assert.equal(a.referidos.activo, false);
  assert.equal(a.referidos.dias, 90);
  assert.equal(a.reactivar.activo, false);
  assert.equal(a.reactivar.dias, 90);
  assert.equal(a.reactivar.porDia, 80);
});

test("lo diario corre en día hábil desde las 7 a. m. de Colombia", () => {
  assert.equal(diaDeCorrer(new Date("2027-01-12T12:30:00Z")), "2027-01-12"); // martes 7:30
  assert.equal(diaDeCorrer(new Date("2027-01-12T11:00:00Z")), null); // martes 6:00
  assert.equal(diaDeCorrer(new Date("2027-01-10T15:00:00Z")), null); // domingo
  assert.equal(diaDeCorrer(new Date("2027-01-11T15:00:00Z")), null); // festivo (Reyes, lunes)
});

test("documentos del crédito: cuántos faltan y qué pedirle", () => {
  const vacio = avanceDocumentos(leerDocumentos(null));
  assert.equal(vacio.recibidos, 0);
  assert.ok(vacio.faltan.some((d) => d.clave === "certificado_laboral"));

  const independiente = leerDocumentos({ tipo: "independiente", estados: { cedula: "recibido", camara_comercio: "no_aplica", inventado: "recibido" } });
  const a = avanceDocumentos(independiente);
  assert.equal(a.recibidos, 1);
  assert.equal(a.total, a.faltan.length + 1, "lo que no aplica no cuenta");
  assert.ok(!a.faltan.some((d) => d.clave === "certificado_laboral" || d.clave === "camara_comercio"));

  const mensaje = mensajeFaltantes("Laura", independiente);
  assert.match(mensaje, /^Hola Laura/);
  assert.match(mensaje, /RUT/);
  assert.doesNotMatch(mensaje, /Cédula/);
});
