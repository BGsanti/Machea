import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { mesPedido } from "./mes";
import { creditosDeCosto, evaluarSaldo, num, pesos, PLANES, tarifaDe, topeDe, valorExcedente, type Tarifa } from "./tarifas";

// El contador de créditos. Base propia en una carpeta temporal.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-creditos-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
delete process.env.DATABASE_URL;
delete process.env.CRM_EMPRESA_INTERNA;

type Modulos = {
  bd: typeof import("@/db/cliente").bd;
  conEmpresa: typeof import("@/db/contexto").conEmpresa;
  esquema: typeof import("@/db/esquema");
  datos: typeof import("./datos");
  permiso: typeof import("./permiso");
  acciones: typeof import("./acciones");
};
let m: Modulos;

const MACHEA = "55555555-5555-4555-8555-555555555555";
const EMPRESA = "66666666-6666-4666-8666-666666666666";
const OTRA = "77777777-7777-4777-8777-777777777777";
type U = import("@/db/contexto").Usuario;
const usuario = (id: string, empresaId: string, rol: U["rol"]): U => ({ id, nombre: id, email: `${id}@prueba.example`, rol, empresaId });
const dueno = usuario("u-cred-dueno", EMPRESA, "admin");
const deMachea = usuario("u-cred-machea", MACHEA, "admin");
const gerenteMachea = usuario("u-cred-gerente", MACHEA, "gerente");

before(async () => {
  const [{ bd }, { conEmpresa }, esquema, datos, permiso, acciones] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/contexto"),
    import("@/db/esquema"),
    import("./datos"),
    import("./permiso"),
    import("./acciones"),
  ]);
  m = { bd, conEmpresa, esquema, datos, permiso, acciones };
  const db = await bd();
  await db.insert(esquema.empresas).values([
    { id: MACHEA, nombre: "Machea" },
    { id: EMPRESA, nombre: "Constructora Créditos", plan: "arranque" },
    { id: OTRA, nombre: "Otra" },
  ]);
  await db.insert(esquema.empresaFuentes).values({ empresaId: MACHEA, tipo: "interna", slug: "machea" });
  await db.insert(esquema.usuarios).values([dueno, deMachea, gerenteMachea].map((u) => ({ id: u.id, empresaId: u.empresaId, name: u.nombre, email: u.email, rol: u.rol, emailVerified: true })));
});
after(() => rmSync(carpeta, { recursive: true, force: true }));

const HOY = new Date("2026-11-20T15:00:00Z");
const NOV = new Date("2026-11-10T15:00:00Z");
let n = 0;
async function fila(empresaId: string, datos: Record<string, unknown>, creadoEn = NOV, origen = "resultado") {
  n++;
  await (await m.bd()).insert(m.esquema.bandejaLeads).values({ empresaId, origen, origenId: `cred-${n}`, datos, procesadoEn: creadoEn, creadoEn });
}
const consumo = () => m.conEmpresa(EMPRESA, () => m.datos.consumoDeCreditos(HOY, HOY), dueno);

test("saldo: avisa al 80 % y al 100 %, y sin plan no hay tope", () => {
  assert.equal(evaluarSaldo(79, 100, 10, 30).nivel, "bien");
  assert.equal(evaluarSaldo(80, 100, 10, 30).nivel, "atento");
  assert.equal(evaluarSaldo(100, 100, 10, 30).nivel, "agotado");
  assert.deepEqual([evaluarSaldo(130, 100, 10, 30).pct, evaluarSaldo(130, 100, 10, 30).quedan], [130, 0]);
  assert.equal(evaluarSaldo(0, 0, 10, 30).nivel, "agotado");
  // Lo que pasa del tope es lo que se cobra aparte; sin tope no hay excedente.
  assert.deepEqual([evaluarSaldo(130, 100, 10, 30).excedente, evaluarSaldo(90, 100, 10, 30).excedente, evaluarSaldo(500, null, 10, 30).excedente], [30, 0, 0]);
  const libre = evaluarSaldo(500, null, 10, 30);
  assert.deepEqual([libre.nivel, libre.pct, libre.proyeccion], ["sin_tope", null, 1500]);
  assert.equal(evaluarSaldo(500, null, 2, 30).proyeccion, null);
});

test("excedente: cuesta más que dentro del plan y es el que dice la página de precios", () => {
  assert.deepEqual([valorExcedente("arranque", 1500), valorExcedente("crecimiento", 1000), valorExcedente("escala", 1000)], [21_000, 12_000, 10_500]);
  assert.deepEqual([valorExcedente("prueba", 1000), valorExcedente(null, 1000), valorExcedente("arranque", 0)], [null, null, 0]);
  const pagina = readFileSync(path.join(import.meta.dirname, "../../../../frontend/public/precios.html"), "utf8");
  for (const p of [PLANES.arranque, PLANES.crecimiento, PLANES.escala]) {
    const mensual = Number((pagina.split(`<h3>${p.etiqueta}</h3>`)[1] ?? "").match(/<b>\$([\d.]+)<\/b>/)?.[1]?.replaceAll(".", ""));
    assert.ok(p.milAdicionales > mensual / (p.creditos / 1000), p.etiqueta);
    assert.ok(pagina.includes(pesos(p.milAdicionales)) && pagina.includes(`${num(p.creditos)} en ${p.etiqueta}`), p.etiqueta);
  }
});

test("tope: manda lo acordado con el cliente, aunque sea cero; si no, el del plan", () => {
  assert.equal(topeDe({ plan: "arranque", creditosMes: null }), PLANES.arranque.creditos);
  assert.equal(topeDe({ plan: "arranque", creditosMes: 0 }), 0);
  assert.equal(topeDe({ plan: null, creditosMes: 9000 }), 9000);
  assert.equal(topeDe({ plan: "constructor", creditosMes: null }), null);
});

test("una tarifa nueva no cambia lo que ya se gastó, y la IA se redondea hacia arriba", () => {
  const vieja = tarifaDe("2026-11-10");
  const tarifas: Tarifa[] = [vieja, { ...vieja, desde: "2027-02-01", minuto: 500 }];
  assert.equal(tarifaDe("2027-01-31", tarifas).minuto, 333);
  assert.equal(tarifaDe("2027-02-01", tarifas).minuto, 500);
  assert.deepEqual([creditosDeCosto(0.003), creditosDeCosto(0.0031), creditosDeCosto(0)], [3, 4, 1]);
});

test("?mes= solo acepta meses pasados", () => {
  assert.equal(m.datos.limitesDelMes(mesPedido("2026-10", HOY)).desde, "2026-10-01");
  for (const malo of ["2027-01", "2026-13", "x", undefined, ["2026-10"]]) assert.equal(mesPedido(malo, HOY), HOY);
  assert.deepEqual(m.datos.limitesDelMes(new Date("2026-12-31T23:00:00Z")), { desde: "2026-12-01", hasta: "2027-01-01", dia: 31, dias: 31 });
});

test("cobra cada llamada según cómo terminó", async () => {
  await fila(EMPRESA, { duracion_ms: 70_000, disconnection_reason: "user_hangup", nombre: "Ana", whatsapp_enviado_en: "2026-11-10T15:05:00Z" }); // 2 min + WhatsApp
  await fila(EMPRESA, { duracion_ms: "60000", motivo_corte: "agent_hangup" }, NOV, "llamada_captacion"); // 1 min justo
  await fila(EMPRESA, { duracion_ms: 20_000, disconnection_reason: "voicemail_reached", sin_contacto: true }); // buzón
  await fila(EMPRESA, { disconnection_reason: "dial_no_answer", sin_contacto: true }); // no contestó
  await fila(EMPRESA, { sin_contacto: true }); // sin razón: no contestó
  await fila(EMPRESA, { disconnection_reason: "dial_failed", sin_contacto: true }); // no salió: gratis
  await fila(EMPRESA, { duracion_ms: "no-es-un-numero" }); // dato raro: ni se cae ni cobra
  await fila(EMPRESA, { duracion_ms: 60_000 }, NOV, "solicitud"); // no es una llamada
  await fila(OTRA, { duracion_ms: 600_000 }); // otra empresa
  const c = await consumo();
  assert.deepEqual(c.porTipo.llamada, { cantidad: 3, veces: 2, creditos: 999 });
  assert.deepEqual(c.porTipo.sin_contacto, { cantidad: 3, veces: 3, creditos: 75 + 45 + 45 });
  assert.deepEqual(c.porTipo.whatsapp, { cantidad: 1, veces: 1, creditos: 14 });
  assert.equal(c.saldo.usados, 999 + 165 + 14);
  assert.equal(c.saldo.tope, 60_000);
  assert.equal(c.porDia[9], c.saldo.usados);
  assert.equal(c.porDia.length, 30);
});

test("el mes se corta a medianoche de Bogotá", async () => {
  const antes = (await consumo()).saldo.usados;
  await fila(EMPRESA, { duracion_ms: 60_000 }, new Date("2026-11-01T04:59:00Z")); // 31 oct, 11:59 p. m.
  assert.equal((await consumo()).saldo.usados, antes);
  await fila(EMPRESA, { duracion_ms: 60_000 }, new Date("2026-11-01T05:00:00Z")); // 1 nov, 12:00 a. m.
  const c = await consumo();
  assert.equal(c.saldo.usados, antes + 333);
  assert.equal(c.porDia[0], 333);
});

test("la IA se anota una sola vez por referencia y las automatizaciones que fallan no cuentan", async () => {
  const antes = (await consumo()).saldo.usados;
  await m.conEmpresa(
    EMPRESA,
    async () => {
      assert.equal(await m.datos.anotarConsumo({ tipo: "ia", referencia: "r1", creditos: 7, usuarioId: dueno.id }), true);
      assert.equal(await m.datos.anotarConsumo({ tipo: "ia", referencia: "r1", creditos: 7 }), false);
      await assert.rejects(m.datos.anotarConsumo({ tipo: "ia", referencia: "r2", creditos: -5 }));
    },
    dueno,
  );
  const db = await m.bd();
  await db.update(m.esquema.consumosCredito).set({ creadoEn: NOV });
  const flujo = { empresaId: EMPRESA, nombreFlujo: "x", objeto: "candidatos", creadoEn: NOV };
  await db.insert(m.esquema.ejecucionesFlujo).values([{ ...flujo, estado: "completada" }, { ...flujo, estado: "error" }]);
  assert.equal((await consumo()).saldo.usados, antes + 7 + 1);
});

test("los movimientos suman lo mismo que el total, menos las automatizaciones", async () => {
  const [c, lista] = await m.conEmpresa(EMPRESA, () => Promise.all([m.datos.consumoDeCreditos(HOY, HOY), m.datos.movimientos(HOY, 100)]), dueno);
  assert.equal(lista.reduce((s, x) => s + x.creditos, 0), c.saldo.usados - (c.porTipo.automatizacion?.creditos ?? 0));
  assert.ok(lista.some((x) => x.que === "Llamada a Ana · 2 min" && x.creditos === 666));
});

test("solo el dueño de Machea ve a todos y asigna planes", async () => {
  assert.equal(await m.conEmpresa(EMPRESA, m.permiso.esDeMachea, dueno), false);
  assert.equal(await m.conEmpresa(MACHEA, m.permiso.esDeMachea, gerenteMachea), false);
  assert.equal(await m.conEmpresa(MACHEA, m.permiso.esDeMachea, deMachea), true);
  const cambio = { empresaId: EMPRESA, plan: "escala" as const, creditosMes: null };
  for (const u of [dueno, gerenteMachea]) assert.equal((await m.conEmpresa(u.empresaId!, () => m.acciones.asignarPlan(cambio), u)).ok, false);
  assert.equal((await consumo()).plan, "arranque");
  const todas = await m.datos.consumoDeTodas(HOY, HOY);
  assert.equal(todas.length, 3);
  assert.equal(todas.find((c) => c.id === OTRA)!.saldo.usados, 3330);
  assert.equal(todas.find((c) => c.id === EMPRESA)!.saldo.usados, (await consumo()).saldo.usados);
});
