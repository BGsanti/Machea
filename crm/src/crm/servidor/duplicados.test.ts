import assert from "node:assert/strict";
import { test } from "node:test";
import { conocidosVacios, llaveCorreo, llaveTelefono, recordar, repetidoDe } from "./duplicados";

test("el mismo teléfono escrito de otra forma es el mismo", () => {
  assert.equal(llaveTelefono("312 555 1001"), "3125551001");
  assert.equal(llaveTelefono("+57 (312) 555-1001"), "3125551001");
  assert.equal(llaveTelefono("573125551001"), "3125551001");
});

test("un teléfono vacío o demasiado corto no cuenta", () => {
  assert.equal(llaveTelefono(""), null);
  assert.equal(llaveTelefono(null), null);
  assert.equal(llaveTelefono("12345"), null);
});

test("el correo se compara sin mayúsculas ni espacios", () => {
  assert.equal(llaveCorreo("  Ana@Correo.COM "), "ana@correo.com");
  assert.equal(llaveCorreo("sin-arroba"), null);
  assert.equal(llaveCorreo(undefined), null);
});

test("reconoce un lead que ya existe por teléfono", () => {
  const c = conocidosVacios();
  recordar(c, { nombre: "Juan Pérez", telefono: "+57 312 555 1001", email: null });
  assert.match(repetidoDe(c, { telefono: "3125551001", email: "" }) ?? "", /Juan Pérez.*teléfono/);
});

test("reconoce un lead que ya existe por correo aunque el teléfono sea otro", () => {
  const c = conocidosVacios();
  recordar(c, { nombre: "Ana Ruiz", telefono: "3001112233", email: "ana@correo.com" });
  assert.match(repetidoDe(c, { telefono: "3209998877", email: "ANA@correo.com" }) ?? "", /Ana Ruiz.*correo/);
});

test("una fila distinta no se marca como repetida", () => {
  const c = conocidosVacios();
  recordar(c, { nombre: "Ana Ruiz", telefono: "3001112233", email: "ana@correo.com" });
  assert.equal(repetidoDe(c, { telefono: "3209998877", email: "otra@correo.com" }), null);
  assert.equal(repetidoDe(c, { telefono: "", email: "" }), null, "sin teléfono ni correo no hay con qué comparar");
});

test("dentro del mismo archivo, la segunda fila repetida se detecta", () => {
  const c = conocidosVacios();
  assert.equal(repetidoDe(c, { telefono: "3125551001", email: "" }), null);
  recordar(c, { nombre: "Primera", telefono: "3125551001", email: "" });
  assert.match(repetidoDe(c, { telefono: "312 555 1001", email: "" }) ?? "", /Primera/);
});
