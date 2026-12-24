import assert from "node:assert/strict";
import test from "node:test";
import { claveDeCaptacion, claveValida, envioDeExterno, esquemaExterno, normalizarCuerpo, scriptDeCaptacion, textoDeAutorizacion } from "./captacion";

// El paquete del formulario nativo (src/crm/quiz/captacion.ts): lo puro, sin base de datos.

test("normalizarCuerpo: entiende los nombres de Elementor, WordPress, Zapier y Wix sin importar acentos ni mayúsculas", () => {
  const n = normalizarCuerpo({ Nombre: "Ana", "Teléfono": "300 123 4567", "E-mail": "ana@correo.com", Message: "Hola", Proyecto: "Suba Park", Acepto: "on", "Llamar ahora": "si" });
  assert.deepEqual(n, { nombre: "Ana", telefono: "300 123 4567", correo: "ana@correo.com", mensaje: "Hola", interes: "Suba Park", autoriza: "on", llamar: "si" });
  assert.deepEqual(normalizarCuerpo(null), {});
  assert.deepEqual(normalizarCuerpo([1, 2]), {});
  assert.deepEqual(normalizarCuerpo({ "campo-raro": "x" }), {}, "lo que no se reconoce se ignora, no entra al lead");
  assert.equal(normalizarCuerpo({ autoriza: ["", "on"] }).autoriza, "on", "una casilla que llega como lista");
});

test("esquema: sin nombre o celular no pasa; la autorización y la llamada son falsas salvo que digan que sí", () => {
  assert.equal(esquemaExterno.safeParse({ nombre: "Ana" }).success, false);
  assert.equal(esquemaExterno.safeParse({ telefono: "3001234567" }).success, false);
  const ok = esquemaExterno.parse({ nombre: "Ana", telefono: "3001234567" });
  assert.equal(ok.autoriza, false);
  assert.equal(ok.llamar, false);
  for (const v of ["true", "on", "SI", "sí", "1", true]) assert.equal(esquemaExterno.parse({ nombre: "A", telefono: "3001234567", autoriza: v }).autoriza, true, String(v));
  for (const v of ["false", "no", "0", "", "off", undefined]) assert.equal(esquemaExterno.parse({ nombre: "A", telefono: "3001234567", autoriza: v }).autoriza, false, String(v));
  assert.equal(esquemaExterno.safeParse({ nombre: "A", telefono: "3001234567", mensaje: "x".repeat(601) }).success, false);
});

test("envioDeExterno: parte el nombre completo, guarda el mensaje y la página, y marca la llamada solo si la pidió", () => {
  const tel = { telefono: "+57 300 123 4567", digitos: "3001234567" };
  const a = envioDeExterno(esquemaExterno.parse({ nombre: "Juan Felipe Gómez Pérez", telefono: "3001234567", mensaje: "Quiero ver el piloto", pagina: "https://aurora.co/contacto", interes: "Suba Park" }), tel);
  assert.equal(a.lead.nombre, "Juan Felipe");
  assert.equal(a.lead.apellidos, "Gómez Pérez");
  assert.equal(a.lead.interes, "Suba Park");
  assert.deepEqual(a.respuestas.map((r) => r.clave), ["mensaje", "pagina"]);
  const b = envioDeExterno(esquemaExterno.parse({ nombre: "Ana", apellido: "Ruiz", telefono: "3001234567", llamar: "si" }), tel);
  assert.equal(b.lead.apellidos, "Ruiz");
  assert.ok(b.respuestas.some((r) => r.clave === "quiere_llamada" && r.valor === "Sí"));
});

test("clave del webhook: la misma para la misma empresa, distinta entre empresas, y solo vale la exacta", () => {
  const a = claveDeCaptacion("aurora");
  assert.equal(a, claveDeCaptacion("aurora"));
  assert.notEqual(a, claveDeCaptacion("otra"));
  assert.equal(a.length, 32);
  assert.equal(claveValida("aurora", a), true);
  assert.equal(claveValida("aurora", ` ${a} `), true, "con espacios al copiar");
  assert.equal(claveValida("otra", a), false, "la de otra empresa no sirve");
  assert.equal(claveValida("aurora", a.slice(0, 31)), false);
  assert.equal(claveValida("aurora", ""), false);
  assert.equal(claveValida("aurora", null), false);
});

test("script: es JavaScript válido aunque el nombre de la empresa traiga comillas o etiquetas, y lleva la autorización", () => {
  for (const empresa of ["Aurora", `O'Brien "Constructora" </script><script>alert(1)</script>`, "Ñandú & Cía."]) {
    const js = scriptDeCaptacion({ urlDestino: "https://www.machea.co/crm/api/captar/aurora", empresa });
    assert.doesNotThrow(() => new Function(js), empresa);
    assert.ok(!js.includes("</script>"));
    assert.ok(js.includes("https://www.machea.co/crm/api/captar/aurora"));
  }
  const js = scriptDeCaptacion({ urlDestino: "https://x.test/api/captar/a", empresa: "Aurora" });
  assert.ok(js.includes(textoDeAutorizacion("Aurora")), "la casilla propia dice a quién se autoriza");
  assert.ok(js.includes("propia.required = true"), "la casilla es obligatoria");
  assert.ok(js.includes("width:18px!important"), "la casilla resiste el CSS global del sitio");
  assert.ok(js.includes("sin autorización"), "sin autorización no se manda nada");
});
