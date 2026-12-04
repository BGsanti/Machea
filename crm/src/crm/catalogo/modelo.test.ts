import assert from "node:assert/strict";
import test from "node:test";
import { amenidadesDelModelo, esBogota, LOCALIDADES_BOGOTA, localidadOficial, motivoFueraDelMatch, segmentoDe } from "./modelo";

test("hay 20 localidades de Bogotá, en el orden del modelo", () => {
  assert.equal(LOCALIDADES_BOGOTA.length, 20);
  assert.equal(LOCALIDADES_BOGOTA[0], "Usaquén");
  assert.equal(LOCALIDADES_BOGOTA[19], "Sumapaz");
});

test("la ciudad se reconoce como Bogotá con o sin tilde ni D.C.", () => {
  for (const c of ["Bogotá", "bogota", "BOGOTÁ D.C.", "Bogotá DC", " bogota d.c "]) assert.ok(esBogota(c), c);
  for (const c of ["Soacha", "Medellín", "", null, undefined]) assert.ok(!esBogota(c), String(c));
});

test("la localidad se escribe como la oficial, venga como venga", () => {
  assert.equal(localidadOficial("usaquen"), "Usaquén");
  assert.equal(localidadOficial("ENGATIVA"), "Engativá");
  assert.equal(localidadOficial("Los Martires"), "Los Mártires");
  assert.equal(localidadOficial("Mártires"), "Los Mártires");
  assert.equal(localidadOficial("Candelaria"), "La Candelaria");
  assert.equal(localidadOficial("11"), "Suba", "por número también");
  assert.equal(localidadOficial("Chicó"), null, "un barrio no es una localidad");
  assert.equal(localidadOficial(""), null);
});

test("el segmento se lee en las formas comunes", () => {
  assert.equal(segmentoDe("VIS"), "vis");
  assert.equal(segmentoDe("vip"), "vip");
  assert.equal(segmentoDe("No VIS"), "no_vis");
  assert.equal(segmentoDe("no_vis"), "no_vis");
  assert.equal(segmentoDe("NOVIS"), "no_vis");
  assert.equal(segmentoDe("lujo"), null);
  assert.equal(segmentoDe(""), null);
});

test("solo quedan las amenidades que el modelo entiende, escritas como él", () => {
  assert.deepEqual(amenidadesDelModelo(["piscina", "GIMNASIO", "Helipuerto", "zona bbq"]), ["Piscina", "Gimnasio", "Zona BBQ"]);
  assert.deepEqual(amenidadesDelModelo(["Piscina", "piscina"]), ["Piscina"], "sin repetidas");
});

const base = { ciudad: "Bogotá", localidad: "Suba", precioDesde: 300_000_000, tipoVivienda: "vis" };

test("un proyecto completo de Bogotá entra al match", () => {
  assert.equal(motivoFueraDelMatch(base), null);
});

test("cada motivo para quedar fuera del match se explica en palabras", () => {
  assert.match(motivoFueraDelMatch({ ...base, ciudad: "Medellín" }) ?? "", /Bogotá/);
  assert.match(motivoFueraDelMatch({ ...base, localidad: null }) ?? "", /localidad/);
  assert.match(motivoFueraDelMatch({ ...base, precioDesde: null }) ?? "", /precio/);
  assert.match(motivoFueraDelMatch({ ...base, precioDesde: 0 }) ?? "", /precio/);
  assert.match(motivoFueraDelMatch({ ...base, tipoVivienda: null }) ?? "", /VIS/);
});

test("fuera de Bogotá no se piden la localidad ni el segmento: el motivo es la ciudad", () => {
  assert.equal(motivoFueraDelMatch({ ciudad: "Cali", localidad: null, precioDesde: null, tipoVivienda: null }), "Está fuera de Bogotá: el match solo cubre Bogotá.");
});
