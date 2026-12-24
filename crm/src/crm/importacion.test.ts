import assert from "node:assert/strict";
import { test } from "node:test";
import { asociarColumnas, completarFila, faltanPorAsociar, leerListaCsv, telefonoDeExcelDanado } from "./importacion";
import { obtenerObjeto } from "./objetos";
import { camposFormulario } from "./validacion";

const utf8 = (t: string) => new TextEncoder().encode(t);
const latin = (t: string) => new Uint8Array([...t].map((c) => c.charCodeAt(0)));
const utf16 = (t: string) => new Uint8Array([0xff, 0xfe, ...[...t].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
const campos = camposFormulario(obtenerObjeto("candidatos")!);
const error = (d: Uint8Array) => {
  const r = leerListaCsv(d);
  return "error" in r ? r.error : null;
};

test("lee el CSV de Excel en español (Windows-1252, UTF-16 y con marca) sin dañar las tildes", () => {
  const texto = "Nombre;Teléfono\nJosé Muñoz;3001112233\n;\n";
  for (const datos of [latin(texto), utf8(texto), utf8(`\uFEFF${texto}`), utf16(texto)]) {
    const r = leerListaCsv(datos);
    assert.ok(!("error" in r));
    assert.deepEqual(r.columnas, ["Nombre", "Teléfono"]);
    assert.equal(r.filas.length, 1, "las filas vacías no cuentan");
    assert.equal(r.filas[0]!.Nombre, "José Muñoz");
  }
});

test("un archivo que no sirve dice por qué", () => {
  assert.match(error(utf8(""))!, /vacío/);
  assert.match(error(utf8(" \n \n"))!, /vacío/);
  assert.match(error(utf8("Nombre,Teléfono\n"))!, /no tiene filas/);
  assert.match(error(new Uint8Array([0x50, 0x4b, 3, 4]))!, /Excel/);
  assert.match(error(new Uint8Array([1, 0, 2, 0, 44]))!, /no parece un CSV/);
  assert.match(error(utf8('Nombre,Teléfono\n"Ana,300\nLuis,301\n'))!, /comillas/);
  assert.match(error(utf8(`Nombre\n${"a\n".repeat(5001)}`))!, /5001 filas/);
});

test("una lista corriente se asocia sola y no exige el estado ni los apellidos", () => {
  const mapa = asociarColumnas(campos, ["Nombre completo", "Celular", "Correo", "Proyecto"]);
  assert.deepEqual(mapa, { nombre: "Nombre completo", telefono: "Celular", email: "Correo", interes: "Proyecto" });
  assert.deepEqual(faltanPorAsociar(campos, mapa), []);
  assert.deepEqual(faltanPorAsociar(campos, { telefono: "Celular" }).map((c) => c.nombre), ["apellidos"]);
  const fila = completarFila(campos, { nombre: "Juan Gómez Pérez" });
  assert.equal(fila.nombre, "Juan");
  assert.equal(fila.apellidos, "Gómez Pérez");
  assert.equal(fila.estado, "nuevo");
  assert.equal(completarFila(campos, { nombre: "Ana", apellidos: "Ríos", estado: "contactado" }).estado, "contactado");
});

test("reconoce el celular que Excel dañó", () => {
  assert.ok(telefonoDeExcelDanado("3,00E+09") && telefonoDeExcelDanado("5.73001E+11"));
  assert.ok(!telefonoDeExcelDanado("+57 300 111 2233"));
});
