import assert from "node:assert/strict";
import { test } from "node:test";
import { DIAS_DE_PRUEBA, ErrorPrueba, LEADS_DE_PRUEBA, evaluarPrueba, fechaDeVencimiento, mensajeDeCierre } from "./prueba";

const AHORA = new Date("2027-01-15T12:00:00Z");
const DIA = 86_400_000;

test("los límites de la prueba son 30 leads y 25 días", () => {
  assert.equal(LEADS_DE_PRUEBA, 30);
  assert.equal(DIAS_DE_PRUEBA, 25);
});

test("el vencimiento cae 25 días después del inicio", () => {
  assert.equal(fechaDeVencimiento(AHORA).getTime() - AHORA.getTime(), 25 * DIA);
});

test("una empresa sin límites no está en prueba y nunca se cierra", () => {
  const e = evaluarPrueba({ leadsMax: null, venceEn: null, leadsUsados: 500, ahora: AHORA });
  assert.equal(e.enPrueba, false);
  assert.equal(e.motivoCierre, null);
  assert.equal(e.diasRestantes, null);
});

test("con 29 de 30 leads todavía admite uno más; con 30 ya no", () => {
  const venceEn = fechaDeVencimiento(AHORA);
  assert.equal(evaluarPrueba({ leadsMax: 30, venceEn, leadsUsados: 29, ahora: AHORA }).motivoCierre, null);
  assert.equal(evaluarPrueba({ leadsMax: 30, venceEn, leadsUsados: 30, ahora: AHORA }).motivoCierre, "leads");
});

test("el día 24 sigue abierta y desde el instante del vencimiento se cierra", () => {
  const inicio = AHORA;
  const venceEn = fechaDeVencimiento(inicio);
  const dia24 = new Date(inicio.getTime() + 24 * DIA);
  assert.equal(evaluarPrueba({ leadsMax: 30, venceEn, leadsUsados: 3, ahora: dia24 }).motivoCierre, null);
  assert.equal(evaluarPrueba({ leadsMax: 30, venceEn, leadsUsados: 3, ahora: venceEn }).motivoCierre, "vencida");
  assert.equal(evaluarPrueba({ leadsMax: 30, venceEn, leadsUsados: 3, ahora: new Date(venceEn.getTime() + DIA) }).motivoCierre, "vencida");
});

test("si se cumplen las dos cosas, manda el vencimiento", () => {
  const venceEn = new Date(AHORA.getTime() - DIA);
  assert.equal(evaluarPrueba({ leadsMax: 30, venceEn, leadsUsados: 30, ahora: AHORA }).motivoCierre, "vencida");
});

test("los días restantes se redondean hacia arriba y no bajan de cero", () => {
  const venceEn = new Date(AHORA.getTime() + 2.2 * DIA);
  assert.equal(evaluarPrueba({ leadsMax: 30, venceEn, leadsUsados: 0, ahora: AHORA }).diasRestantes, 3);
  assert.equal(evaluarPrueba({ leadsMax: 30, venceEn: new Date(AHORA.getTime() - 5 * DIA), leadsUsados: 0, ahora: AHORA }).diasRestantes, 0);
});

test("un tope de leads sin fecha de vencimiento también cuenta como prueba", () => {
  const e = evaluarPrueba({ leadsMax: 30, venceEn: null, leadsUsados: 0, ahora: AHORA });
  assert.equal(e.enPrueba, true);
  assert.equal(e.diasRestantes, null);
});

test("el mensaje dice el motivo y el error lo lleva", () => {
  const llena = evaluarPrueba({ leadsMax: 30, venceEn: null, leadsUsados: 30, ahora: AHORA });
  assert.match(mensajeDeCierre(llena), /30 leads/);
  const vencida = evaluarPrueba({ leadsMax: 30, venceEn: new Date(AHORA.getTime() - DIA), leadsUsados: 1, ahora: AHORA });
  assert.match(mensajeDeCierre(vencida), /25 días/);
  const err = new ErrorPrueba(llena);
  assert.equal(err.name, "ErrorPrueba");
  assert.equal(err.message, mensajeDeCierre(llena));
});
