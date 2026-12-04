import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { COLUMNAS, ErrorArchivo, filaAProyecto, habitacionesDe, LIMITES, leerArchivo, mapeoAutomatico, numeroDe, plantillaCsv, proyectosDelArchivo } from "./importar";

const texto = (s: string) => new TextEncoder().encode(s);
const muestraXlsx = () => new Uint8Array(readFileSync(path.join(import.meta.dirname, "muestras", "proyectos.xlsx")));

test("los números se leen como los escribe la gente en Colombia", () => {
  assert.equal(numeroDe("$ 254.100.000"), 254_100_000);
  assert.equal(numeroDe("254,100,000"), 254_100_000);
  assert.equal(numeroDe("254100000"), 254_100_000);
  assert.equal(numeroDe("45,5"), 45.5);
  assert.equal(numeroDe("45.5"), 45.5);
  assert.equal(numeroDe("1.234.567,89"), 1_234_567.89);
  assert.equal(numeroDe("254 millones"), 254_000_000);
  assert.equal(numeroDe("$654M"), 654_000_000);
  assert.equal(numeroDe(""), null);
  assert.equal(numeroDe("a consultar"), null);
  assert.equal(numeroDe("-5"), null, "nada negativo");
});

test("las habitaciones se leen en las formas comunes", () => {
  assert.deepEqual(habitacionesDe("2"), [2]);
  assert.deepEqual(habitacionesDe("2;3"), [2, 3]);
  assert.deepEqual(habitacionesDe("2 y 3"), [2, 3]);
  assert.deepEqual(habitacionesDe("1 a 3"), [1, 2, 3]);
  assert.deepEqual(habitacionesDe("3, 2, 3"), [2, 3]);
  assert.deepEqual(habitacionesDe("estudio"), []);
});

test("las columnas se reconocen por su nombre, con o sin tildes y sinónimos", () => {
  const m = mapeoAutomatico(["Nombre del proyecto", "CIUDAD", "Localidad", "Precio desde", "VIS / No VIS", "Alcobas", "Área (m²)", "Zonas comunes", "Otra cosa"]);
  assert.equal(m.nombre, 0);
  assert.equal(m.ciudad, 1);
  assert.equal(m.localidad, 2);
  assert.equal(m.precio_desde, 3);
  assert.equal(m.segmento, 4);
  assert.equal(m.habitaciones, 5);
  assert.equal(m.area_desde, 6);
  assert.equal(m.amenidades, 7);
  assert.equal(m.url, null, "lo que no está queda sin columna");
});

test("un CSV con punto y coma y tildes de Excel en español se lee bien", async () => {
  // Excel en español guarda los CSV en Windows-1252 y separados por «;».
  const csv = "Nombre;Ciudad;Precio desde\nTorre Fontibón;Bogotá;$ 300.000.000\n";
  const latin1 = Uint8Array.from([...csv].map((c) => c.charCodeAt(0)));
  const t = await leerArchivo("proyectos.csv", latin1);
  assert.deepEqual(t.columnas, ["Nombre", "Ciudad", "Precio desde"]);
  assert.deepEqual(t.filas, [["Torre Fontibón", "Bogotá", "$ 300.000.000"]]);
});

test("un CSV en UTF-8 con BOM y comas también", async () => {
  const t = await leerArchivo("p.csv", texto("﻿nombre,ciudad\nSuba Park,Bogotá\n"));
  assert.deepEqual(t.columnas, ["nombre", "ciudad"]);
  assert.deepEqual(t.filas, [["Suba Park", "Bogotá"]]);
});

test("un Excel real: lee la primera hoja y se salta las filas vacías", async () => {
  const t = await leerArchivo("proyectos.xlsx", muestraXlsx());
  assert.equal(t.columnas[0], "Nombre del proyecto");
  assert.equal(t.filas.length, 3);
  assert.equal(t.filas[0]![0], "Bosques del Portal");
  assert.equal(t.filas[0]![3], "254100000");
  assert.ok(!t.filas.some((f) => f.includes("esto")), "la segunda hoja no se lee");
});

test("un JSON como lista de proyectos o dentro de «proyectos»", async () => {
  const lista = [{ nombre: "Alamo", ciudad: "Bogotá", habitaciones: [2, 3], precio_desde: 263000000 }];
  for (const cuerpo of [lista, { proyectos: lista }]) {
    const t = await leerArchivo("p.json", texto(JSON.stringify(cuerpo)));
    assert.deepEqual(t.columnas, ["nombre", "ciudad", "habitaciones", "precio_desde"]);
    assert.deepEqual(t.filas, [["Alamo", "Bogotá", "2;3", "263000000"]]);
  }
});

test("los archivos que no sirven se rechazan con un mensaje claro", async () => {
  await assert.rejects(leerArchivo("viejo.xls", Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])), (e: unknown) => e instanceof ErrorArchivo && /\.xlsx|CSV/.test(e.message));
  await assert.rejects(leerArchivo("x.pdf", texto("%PDF-1.4")), ErrorArchivo);
  await assert.rejects(leerArchivo("p.json", texto("{no es json")), ErrorArchivo);
  await assert.rejects(leerArchivo("p.json", texto('{"a":1}')), ErrorArchivo, "un JSON sin lista de proyectos");
  await assert.rejects(leerArchivo("p.csv", texto("")), ErrorArchivo, "vacío");
  await assert.rejects(leerArchivo("p.csv", new Uint8Array(LIMITES.bytes + 1)), (e: unknown) => e instanceof ErrorArchivo && /MB/.test(e.message));
  const muchas = "nombre\n" + Array.from({ length: LIMITES.filas + 1 }, (_, i) => `P${i}`).join("\n");
  await assert.rejects(leerArchivo("p.csv", texto(muchas)), (e: unknown) => e instanceof ErrorArchivo && /1000/.test(e.message));
});

test("una fila completa de Bogotá queda lista para el match", () => {
  const columnas = ["nombre", "ciudad", "localidad", "precio_desde", "segmento", "habitaciones", "area_desde", "amenidades", "operacion", "url"];
  const r = filaAProyecto(["Bosques del Portal", "Bogota D.C.", "usme", "$254.100.000", "VIS", "2;3", "42", "Gimnasio; Zona BBQ; Helipuerto", "Venta", "https://x.co/bp"], mapeoAutomatico(columnas));
  assert.deepEqual(r.errores, []);
  assert.equal(r.fueraDelMatch, null);
  assert.deepEqual(r.proyecto, {
    nombre: "Bosques del Portal",
    ciudad: "Bogotá",
    localidad: "Usme",
    barrio: null,
    direccion: null,
    precioDesde: 254_100_000,
    tipoVivienda: "vis",
    habitaciones: [2, 3],
    banos: null,
    areaDesde: 42,
    amenidades: ["Gimnasio", "Zona BBQ", "Helipuerto"],
    operacion: "venta",
    descripcion: null,
    sitioWeb: "https://x.co/bp",
  });
});

test("sin nombre la fila no se carga; sin precio se carga pero no entra al match", () => {
  const m = mapeoAutomatico(["nombre", "ciudad", "localidad", "precio_desde", "segmento"]);
  assert.match(filaAProyecto(["", "Bogotá", "Suba", "1", "VIS"], m).errores.join(), /nombre/);
  const sinPrecio = filaAProyecto(["Suba Park", "Bogotá", "Suba", "", "VIS"], m);
  assert.deepEqual(sinPrecio.errores, []);
  assert.match(sinPrecio.fueraDelMatch ?? "", /precio/);
});

test("una URL que no es web se descarta y se avisa", () => {
  const r = filaAProyecto(["P", "javascript:alert(1)"], mapeoAutomatico(["nombre", "url"]));
  assert.equal(r.proyecto?.sitioWeb, null);
  assert.match(r.avisos.join(), /URL/);
});

test("el archivo completo: repetidos, filas malas y resumen", async () => {
  const csv = "nombre,ciudad,localidad,precio_desde,segmento\nA,Bogotá,Suba,300000000,VIS\nB,Cali,,200000000,VIS\n,Bogotá,Suba,1,VIS\na,Bogotá,Suba,1,VIS\n";
  const r = proyectosDelArchivo(await leerArchivo("p.csv", texto(csv)));
  assert.deepEqual(r.proyectos.map((p) => p.proyecto.nombre), ["A", "B"]);
  assert.deepEqual(r.proyectos.map((p) => p.fueraDelMatch === null), [true, false]);
  assert.deepEqual(r.errores.map((e) => e.fila), [4, 5], "la fila del nombre vacío y la del repetido (A y a son el mismo)");
  assert.match(r.errores[1]!.mensaje, /fila 2/);
});

test("la plantilla trae todas las columnas y una fila de ejemplo que se puede volver a subir", async () => {
  const t = await leerArchivo("plantilla.csv", texto(plantillaCsv()));
  assert.deepEqual(t.columnas, COLUMNAS.map((c) => c.clave));
  const r = proyectosDelArchivo(t);
  assert.equal(r.errores.length, 0);
  assert.equal(r.proyectos.length, 1);
  assert.equal(r.proyectos[0]!.fueraDelMatch, null, "el ejemplo entra al match");
});
