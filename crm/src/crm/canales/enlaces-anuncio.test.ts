import assert from "node:assert/strict";
import { test } from "node:test";
import { direccionPublica, PARAMETROS_META } from "./enlaces";

test("el destino del anuncio sale completo: lo relativo va sobre el sitio de quien mira", () => {
  assert.equal(direccionPublica("/p/torre-norte", "https://www.machea.co"), "https://www.machea.co/p/torre-norte");
  assert.equal(direccionPublica("https://otro.co/experiencia/index.html?f=acme", "https://www.machea.co"), "https://otro.co/experiencia/index.html?f=acme");
});

test("los parámetros del anuncio llevan los ids de campaña, conjunto y anuncio", () => {
  for (const clave of ["campaign_id={{campaign.id}}", "adset_id={{adset.id}}", "ad_id={{ad.id}}"]) assert.ok(PARAMETROS_META.includes(clave));
});
