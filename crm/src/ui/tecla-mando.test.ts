import assert from "node:assert/strict";
import { test } from "node:test";
import { pasosDe } from "../crm/ui/shell/recorrido";
import { teclaMando } from "./tecla-mando";

test("la tecla de los atajos es ⌘ en Mac y Ctrl en lo demás", () => {
  assert.equal(teclaMando("Win32"), "Ctrl");
  assert.equal(teclaMando("Linux x86_64"), "Ctrl");
  assert.equal(teclaMando("MacIntel"), "⌘");
  assert.equal(teclaMando("iPhone"), "⌘");
});

test("el recorrido nombra solo la tecla de este computador", () => {
  const texto = (mando: "Ctrl" | "⌘") => pasosDe("admin", false, mando).find((p) => p.id === "buscar")!.texto;
  assert.ok(texto("Ctrl").endsWith("El atajo es Ctrl + K."));
  assert.ok(!texto("Ctrl").includes("⌘"));
  assert.ok(texto("⌘").endsWith("El atajo es ⌘ + K."));
});
