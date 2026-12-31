import assert from "node:assert/strict";
import test from "node:test";
import { indicadores } from "./indicadores";
import { ErrorPauta, leerPauta } from "./pauta";

// El CSV que se descarga de Ads Manager y los indicadores que salen de él. Todo puro.
const ES = [
  "Nombre de la campaña,Nombre del conjunto de anuncios,Nombre del anuncio,Identificador de la campaña,Identificador del conjunto de anuncios,Identificador del anuncio,Importe gastado (COP),Impresiones,Alcance,Clics en el enlace,Inicio del informe,Fin del informe",
  "Lanzamiento,Suba 25-40,Video sala,120212345678901234,120212345678909999,120212345678905555,38200,4100,3000,82,2026-12-01,2026-12-28",
].join("\n");

test("lee el CSV en español con sus ids completos", () => {
  const { filas, descartadas } = leerPauta(ES, "COP");
  assert.equal(descartadas, 0);
  assert.deepEqual(filas[0], {
    campana: "Lanzamiento", conjunto: "Suba 25-40", anuncio: "Video sala",
    campanaId: "120212345678901234", conjuntoId: "120212345678909999", anuncioId: "120212345678905555",
    desde: "2026-12-01", hasta: "2026-12-28", gasto: 38200, impresiones: 4100, clics: 82, alcance: 3000,
  });
});

test("en inglés y por día: usa el día y junta las filas repetidas sin sumar el alcance", () => {
  const csv = [
    "Campaign name,Amount spent (COP),Impressions,Reach,Link clicks,Day,Reporting starts,Reporting ends",
    "Launch,1000,100,90,3,2026-12-02,2026-12-01,2026-12-28",
    "Launch,500,50,40,1,2026-12-02,2026-12-01,2026-12-28",
    "Launch,200,20,20,0,2026-12-03,2026-12-01,2026-12-28",
  ].join("\n");
  const { filas } = leerPauta(csv, "COP");
  assert.deepEqual(filas.map((f) => [f.desde, f.hasta, f.gasto, f.impresiones, f.clics, f.alcance]), [
    ["2026-12-02", "2026-12-02", 1500, 150, 4, null],
    ["2026-12-03", "2026-12-03", 200, 20, 0, 20],
  ]);
  assert.equal(filas[0]!.campanaId, null);
});

test("salta filas de total y ids que Excel dañó; acepta miles con punto y fechas dd/mm/aaaa", () => {
  const csv = [
    "Nombre de la campaña;Identificador de la campaña;Importe gastado (COP);Impresiones;Inicio del informe;Fin del informe",
    ";;40.000;4.000;01/12/2026;28/12/2026",
    "Oferta;1,20212E+17;38.200;4.100;01/12/2026;28/12/2026",
  ].join("\n");
  const { filas, descartadas } = leerPauta(csv, "COP");
  assert.equal(descartadas, 1);
  assert.equal(filas.length, 1);
  assert.deepEqual([filas[0]!.campanaId, filas[0]!.gasto, filas[0]!.impresiones, filas[0]!.desde], [null, 38200, 4100, "2026-12-01"]);
});

test("rechaza lo que no sirve, con un mensaje que dice qué hacer", () => {
  assert.throws(() => leerPauta("a,b\n1,2", "COP"), (e) => e instanceof ErrorPauta && /nombre de la campaña/i.test(e.message));
  assert.throws(() => leerPauta("Nombre de la campaña,Importe gastado (COP)\nX,10", "COP"), /fechas/i);
  assert.throws(() => leerPauta("Campaign name,Amount spent (USD),Day\nX,10,2026-12-01", "COP"), /USD/);
});

test("indicadores: sin dato no hay cifra, y el retorno usa solo lo que gana la empresa", () => {
  const base = { gasto: 100000, gastoImpresiones: 80000, gastoClics: 80000, impresiones: 20000, clicsAnuncio: 200, leads: 10, calificados: 4, citas: 2, ventas: 1, valorVentas: 200_000_000 };
  const i = indicadores(base, 3);
  assert.equal(i.ctr, 0.01);
  assert.equal(i.cpc, 400);
  assert.equal(i.cpm, 4000);
  assert.equal(i.porLead, 10000);
  assert.equal(i.porCalificado, 25000);
  assert.equal(i.porCita, 50000);
  assert.equal(i.retorno, 60);
  assert.equal(indicadores(base, null).retorno, null);
  const sin = indicadores({ ...base, gasto: null, gastoImpresiones: 0, gastoClics: 0, impresiones: null, clicsAnuncio: null }, 100);
  assert.deepEqual([sin.ctr, sin.cpc, sin.cpm, sin.porLead, sin.retorno], [null, null, null, null, null]);
});
