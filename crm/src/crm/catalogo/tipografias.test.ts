import assert from "node:assert/strict";
import test from "node:test";
import { familiaCss, TIPOGRAFIAS, tipografiaPermitida, urlGoogleFonts } from "./tipografias";

test("una fuente de la lista se reconoce sin importar mayúsculas, espacios ni comillas; lo demás no", () => {
  assert.equal(tipografiaPermitida("Montserrat"), "Montserrat");
  assert.equal(tipografiaPermitida("  montserrat "), "Montserrat");
  assert.equal(tipografiaPermitida('"Open Sans"'), "Open Sans");
  assert.equal(tipografiaPermitida("'plus jakarta sans'"), "Plus Jakarta Sans");
  for (const no of ["Helvetica Neue", "Comic Sans MS", "", "Montserrat; } body { display:none", "x".repeat(300), null, undefined, 42]) {
    assert.equal(tipografiaPermitida(no), null, String(no));
  }
});

test("la lista no repite fuentes y todas se pueden escribir en una dirección de Google Fonts", () => {
  assert.equal(new Set(TIPOGRAFIAS.map((t) => t.toLowerCase())).size, TIPOGRAFIAS.length);
  for (const t of TIPOGRAFIAS) assert.match(urlGoogleFonts(t), /^https:\/\/fonts\.googleapis\.com\/css2\?family=[A-Za-z0-9+]+:wght@400;700&display=swap$/, t);
});

test("la dirección de Google Fonts y el font-family llevan el nombre de la fuente", () => {
  assert.equal(urlGoogleFonts("Open Sans"), "https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;700&display=swap");
  assert.ok(familiaCss("Open Sans").startsWith('"Open Sans", system-ui'));
});
