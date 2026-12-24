import assert from "node:assert/strict";
import test from "node:test";
import { rangoDeHoras, repartirCarriles } from "./agenda";

test("agenda: las citas que se cruzan van en columnas distintas y las que no, a todo el ancho", () => {
  const r = repartirCarriles([
    { id: "a", inicio: 600, fin: 660 },
    { id: "b", inicio: 600, fin: 630 },
    { id: "c", inicio: 630, fin: 700 }, // cabe donde terminó b
    { id: "d", inicio: 700, fin: 730 }, // empieza cuando termina c: ya no se cruza con nadie
  ]);
  assert.deepEqual(r.get("a"), { carril: 0, de: 2 });
  assert.deepEqual(r.get("b"), { carril: 1, de: 2 });
  assert.deepEqual(r.get("c"), { carril: 1, de: 2 });
  assert.deepEqual(r.get("d"), { carril: 0, de: 1 });
  assert.equal(repartirCarriles([]).size, 0);
});

test("agenda: la cuadrícula se estira para una cita de madrugada o de noche", () => {
  assert.deepEqual(rangoDeHoras([], [7, 21]), [7, 21]);
  assert.deepEqual(rangoDeHoras([{ inicio: 330, fin: 390 }, { inicio: 1290, fin: 1380 }], [7, 21]), [5, 23]);
  assert.deepEqual(rangoDeHoras([{ inicio: 0, fin: 1440 }], [7, 21]), [0, 24]);
});
