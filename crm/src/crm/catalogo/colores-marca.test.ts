import assert from "node:assert/strict";
import test from "node:test";
import { coloresDominantes } from "./colores-marca";

/** Una imagen RGBA de prueba: bloques de color con la cantidad de píxeles que se pida. */
function imagen(...bloques: [r: number, g: number, b: number, a: number, cuantos: number][]): Uint8ClampedArray {
  const datos: number[] = [];
  for (const [r, g, b, a, n] of bloques) for (let i = 0; i < n; i++) datos.push(r, g, b, a);
  return Uint8ClampedArray.from(datos);
}

const canal = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);

test("de un logo se sacan sus colores, sin el fondo blanco ni lo transparente, el más presente primero", () => {
  const logo = imagen(
    [255, 255, 255, 255, 5000], // fondo blanco
    [10, 10, 10, 0, 5000], // transparente
    [0, 132, 61, 255, 800], // verde (el más grande)
    [214, 40, 40, 255, 300], // rojo
    [2, 134, 63, 255, 200], // casi el mismo verde: no se repite
  );
  const colores = coloresDominantes(logo);
  assert.equal(colores.length, 2);
  assert.ok(canal(colores[0]!, 0) < 10 && canal(colores[0]!, 1) > 125, `verde esperado, vino ${colores[0]}`);
  assert.ok(canal(colores[1]!, 0) > 200, `rojo esperado, vino ${colores[1]}`);
});

test("un logo todo blanco o vacío no da colores, y se respeta el máximo pedido", () => {
  assert.deepEqual(coloresDominantes(imagen([255, 255, 255, 255, 100])), []);
  assert.deepEqual(coloresDominantes(new Uint8ClampedArray(0)), []);
  const variado = imagen([200, 0, 0, 255, 50], [0, 200, 0, 255, 40], [0, 0, 200, 255, 30], [200, 200, 0, 255, 20]);
  assert.equal(coloresDominantes(variado, 2).length, 2);
});
