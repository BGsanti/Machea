import assert from "node:assert/strict";
import test from "node:test";
import { matiz, normalizarSitio, validarBienvenida } from "./datos";

const base = { nombre: "Casa Linda", sistema: "ninguno", dolores: [] as string[] };

test("normalizarSitio acepta dominios sueltos y descarta lo que no lo es", () => {
  assert.equal(normalizarSitio("casalinda.co"), "https://casalinda.co");
  assert.equal(normalizarSitio("http://www.casalinda.co/proyectos?x=1"), "http://www.casalinda.co");
  assert.equal(normalizarSitio("  "), null);
  assert.equal(normalizarSitio("no es un sitio"), null);
  assert.equal(normalizarSitio("localhost"), null);
});

test("validarBienvenida exige nombre y sistema conocido", () => {
  assert.equal(validarBienvenida({ ...base, nombre: " a " }).ok, false);
  assert.equal(validarBienvenida({ ...base, sistema: "inventado" }).ok, false);
  assert.equal(validarBienvenida(base).ok, true);
});

test("validarBienvenida limpia colores, dolores y texto libre", () => {
  const r = validarBienvenida({
    nombre: "  <b>Casa</b>   Linda ",
    sitio: "casalinda.co",
    primario: "#179BA7",
    acento: "no-es-color",
    sistema: "otro",
    sistemaOtro: "  Mi   sistema <x> ",
    dolores: ["tarde", "tarde", "pauta", "frios", "inventado"],
  });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.datos.nombre, "Casa Linda");
  assert.equal(r.datos.sitio, "https://casalinda.co");
  assert.deepEqual(r.datos.colores, { primario: "#179ba7", secundario: "#179ba7", acento: "#179ba7" });
  assert.equal(r.datos.sistemaOtro, "Mi sistema");
  assert.deepEqual(r.datos.dolores, ["tarde", "pauta"]);
});

test("la ciudad es opcional y llega limpia", () => {
  const con = validarBienvenida({ ...base, ciudad: "  <i>Medellín</i>  " });
  assert.ok(con.ok && con.datos.ciudad === "Medellín");
  const sin = validarBienvenida(base);
  assert.ok(sin.ok && sin.datos.ciudad === null);
});

test("sin color válido se usa el coral de Machea", () => {
  const r = validarBienvenida({ ...base, primario: "rojo" });
  assert.ok(r.ok && r.datos.colores.primario === "#ff6259");
});

test("el texto libre solo se guarda con «Otro sistema»", () => {
  const r = validarBienvenida({ ...base, sistemaOtro: "algo" });
  assert.ok(r.ok && r.datos.sistemaOtro === null);
});

test("matiz oscurece y aclara sin salirse de rango", () => {
  assert.equal(matiz("#ffffff", -0.5), "#808080");
  assert.equal(matiz("#000000", 0.5), "#808080");
  assert.match(matiz("#ff6259", 0.3), /^#[0-9a-f]{6}$/);
});
