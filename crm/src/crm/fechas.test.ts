import assert from "node:assert/strict";
import { test } from "node:test";
import { aHoraLocal, desdeHoraLocal, esFechaValida, proximaHoraDeCita } from "./fechas";

test("esFechaValida solo acepta fechas que existen", () => {
  for (const buena of ["2026-10-26", "2028-02-29", "0001-01-01", "9999-12-31"]) assert.equal(esFechaValida(buena), true, buena);
  for (const mala of ["2026-13-45", "2026-02-30", "2027-02-29", "2026-00-10", "2026-1-1", "26-10-2026", "no-fecha", "", "2026-10-26T10:00"]) {
    assert.equal(esFechaValida(mala), false, mala);
  }
});

test("al agendar propone una hora de atención, nunca la madrugada", () => {
  const propone = (local: string) => aHoraLocal(proximaHoraDeCita(desdeHoraLocal(local)!));
  assert.equal(propone("2026-12-28T09:10"), "2026-12-28T09:30");
  assert.equal(propone("2026-12-28T17:00"), "2026-12-28T17:00");
  assert.equal(propone("2026-12-28T17:20"), "2026-12-29T10:00");
  assert.equal(propone("2026-12-28T03:00"), "2026-12-28T10:00");
  assert.equal(propone("2026-12-31T23:50"), "2027-01-01T10:00");
});
