import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { ADAPTADORES, fecha } from "./adaptadores";
import { diasParaLlamar, festivos, sePuedeLlamar } from "./habiles";
import type { Pedir } from "./pedir";
import { PROVEEDORES } from "./proveedores";
import { limpiarContacto } from "./sincronizar";
import { cuando } from "./ui/cuando";
import { envioDeFacebook } from "../facebook/datos";
import { firmaDeMeta } from "../facebook/graph";
import { columnaDeLlegada, deHojaDeExcel, fechaDeLista } from "../importacion";
import { enlaceClaude } from "../mcp/enlace";

const con = (respuesta: unknown, visto: { url?: string; opciones?: unknown } = {}): Pedir => async (url, opciones) => {
  visto.url = url;
  visto.opciones = opciones;
  return respuesta;
};

test("festivos de Colombia 2026 y 2027, y qué días se puede llamar", () => {
  const f = festivos(2026);
  for (const d of ["2026-01-01", "2026-01-12", "2026-03-23", "2026-04-02", "2026-04-03", "2026-05-01", "2026-05-18", "2026-06-08", "2026-06-15", "2026-06-29", "2026-07-20", "2026-08-07", "2026-08-17", "2026-10-12", "2026-11-02", "2026-11-16", "2026-12-08", "2026-12-25"]) assert.ok(f.has(d), d);
  assert.equal(f.size, 18);
  assert.ok(festivos(2027).has("2027-01-11"));
  assert.ok(!sePuedeLlamar("2026-12-25"), "Navidad");
  assert.ok(!sePuedeLlamar("2026-12-27"), "domingo");
  assert.ok(sePuedeLlamar("2026-12-26"), "sábado");
  assert.deepEqual(diasParaLlamar("2026-12-25", 3), ["2026-12-26", "2026-12-28", "2026-12-29"]);
});

test("cada CRM con clave tiene su adaptador, y rechaza claves con mala forma antes de llamar a nadie", () => {
  for (const p of PROVEEDORES.filter((x) => x.via === "clave")) {
    assert.ok(ADAPTADORES[p.id], p.id);
    assert.ok(ADAPTADORES[p.id]!.revisar(Object.fromEntries(p.campos.map((c) => [c.id, ""]))), `${p.id} vacío`);
  }
  assert.ok(ADAPTADORES.kommo!.revisar({ subdominio: "evil.com/x", token: "abcdef123" }));
  assert.equal(ADAPTADORES.kommo!.revisar({ subdominio: "https://MiEmpresa.kommo.com/", token: "abcdef123" }), null);
  assert.ok(ADAPTADORES.bitrix24!.revisar({ webhook: "https://127.0.0.1/rest/1/abc123/" }));
  assert.equal(ADAPTADORES.bitrix24!.revisar({ webhook: "https://miempresa.bitrix24.es/rest/1/abc123def456/" }), null);
});

test("Wasi: lee la lista que llega como objeto y sabe cuándo parar", async () => {
  const r = { total: "3", "0": { id_client: 7, first_name: "Laura", last_name: "Gómez", cell_phone: "3001234567", client_origin_label: "Metrocuadrado", created_at: "2024-05-01 10:00:00" }, "1": { id_client: 8, first_name: "Sin datos" }, status: "success" };
  const p = await ADAPTADORES.wasi!.pagina({ empresa: "1", token: "abcdef" }, null, con(r));
  assert.equal(p.contactos.length, 2);
  assert.equal(p.contactos[0]!.origen, "Metrocuadrado");
  assert.equal(p.contactos[0]!.creadoEn!.toISOString(), "2024-05-01T15:00:00.000Z");
  assert.equal(p.siguiente, "2");
  assert.equal((await ADAPTADORES.wasi!.pagina({ empresa: "1", token: "abcdef" }, "2", con({ total: "3", "0": { id_client: 9 } }))).siguiente, null);
  await assert.rejects(() => ADAPTADORES.wasi!.pagina({ empresa: "1", token: "abcdef" }, null, con({ status: "error", code: "0" })), /credenciales/);
});

test("HubSpot, Pipedrive, Kommo y GoHighLevel: datos y página siguiente", async () => {
  const visto: { url?: string } = {};
  const h = await ADAPTADORES.hubspot!.pagina({ token: "x" }, "33", con({ results: [{ id: "1", properties: { firstname: "Ana", lastname: "Ruiz", phone: "+57 300 111 2233", email: "ANA@x.co" } }], paging: { next: { after: "44" } } }, visto));
  assert.equal(h.siguiente, "44");
  assert.match(visto.url!, /after=33/);
  assert.equal(limpiarContacto(h.contactos[0]!)!.email, "ana@x.co");
  const pd = await ADAPTADORES.pipedrive!.pagina({ token: "x" }, null, con({ data: [{ id: 5, name: "Juan Pérez", phones: [{ value: "1", primary: false }, { value: "3009998877", primary: true }], emails: [] }], additional_data: { next_cursor: null } }));
  assert.equal(pd.contactos[0]!.telefono, "3009998877");
  assert.equal(pd.siguiente, null);
  const k = await ADAPTADORES.kommo!.pagina({ subdominio: "mi", token: "x" }, null, con({ _embedded: { contacts: [{ id: 1, name: "Eva", custom_fields_values: [{ field_code: "PHONE", values: [{ value: "3005556677" }] }], created_at: 1700000000 }] } }));
  assert.equal(k.contactos[0]!.telefono, "3005556677");
  assert.equal(k.siguiente, "2");
  assert.equal((await ADAPTADORES.kommo!.pagina({ subdominio: "mi", token: "x" }, "2", con(null))).siguiente, null);
  const g = await ADAPTADORES.gohighlevel!.pagina({ ubicacion: "abc", token: "x" }, null, con({ total: 1, contacts: [{ id: "c1", firstName: "Leo", dnd: true, phone: "+573001112233" }] }));
  assert.equal(g.contactos[0]!.noContactar, true);
  assert.equal(g.siguiente, null);
});

test("un contacto sin teléfono ni correo no entra; las fechas absurdas se descartan", () => {
  const base = { externoId: "1", nombre: "Ana María Ruiz", apellidos: null, telefono: null, email: null, ciudad: null, interes: null, origen: null, nota: null, creadoEn: null, noContactar: false };
  assert.equal(limpiarContacto(base), null);
  assert.equal(limpiarContacto({ ...base, telefono: "300 123 45 67" })!.telefono?.replace(/\D/g, "").slice(-10), "3001234567");
  assert.equal(fecha("2999-01-01T00:00:00Z"), null);
  assert.equal(fecha("ayer"), null);
});

test("Excel: títulos, celdas vacías, números y fechas", () => {
  const r = deHojaDeExcel([[null, null], ["Nombre", "Celular", null, "Fecha creación"], ["Laura", 3001234567, "x", new Date("2024-03-01T00:00:00Z")], [null, null, null, null], ["Leo", null, null, null]]);
  assert.ok("filas" in r);
  assert.deepEqual(r.filas, [{ Nombre: "Laura", Celular: "3001234567", "Fecha creación": "2024-03-01" }, { Nombre: "Leo", Celular: "", "Fecha creación": "" }]);
  assert.equal(columnaDeLlegada(r.columnas), "Fecha creación");
  assert.ok("error" in deHojaDeExcel([["Nombre"]]));
  assert.equal(fechaDeLista("15/03/2024")!.toISOString(), "2024-03-15T17:00:00.000Z");
  assert.equal(fechaDeLista("2024-03-15 10:20")!.toISOString(), "2024-03-15T17:00:00.000Z");
  for (const mala of ["31/02/2024", "2999-01-01", "hoy", ""]) assert.equal(fechaDeLista(mala), null, mala);
});

test("Facebook: la firma del aviso y las respuestas del formulario", () => {
  const app = { id: "1", secreto: "secreto-de-prueba", config: "2" };
  const cuerpo = '{"object":"page"}';
  const firma = `sha256=${createHmac("sha256", app.secreto).update(cuerpo).digest("hex")}`;
  assert.ok(firmaDeMeta(app, cuerpo, firma));
  assert.ok(!firmaDeMeta(app, `${cuerpo} `, firma));
  assert.ok(!firmaDeMeta(app, cuerpo, null));
  const e = envioDeFacebook("123456789", { creadoEn: null, anuncio: null, campos: [{ nombre: "full_name", valor: "Laura Gómez Díaz" }, { nombre: "phone_number", valor: "+573001234567" }, { nombre: "email", valor: "LAURA@x.co" }, { nombre: "¿qué_proyecto_te_interesa?", valor: "torre_norte" }] });
  assert.equal(e.lead.nombre, "Laura");
  assert.equal(e.lead.email, "laura@x.co");
  assert.equal(e.lead.interes, "Torre norte");
  assert.equal(e.digitos, "3001234567");
  assert.equal(envioDeFacebook("123456789", { creadoEn: null, anuncio: null, campos: [{ nombre: "email", valor: "a@b.co" }] }).digitos, "fb123456789");
});

test("textos de la pantalla", () => {
  const ahora = Date.parse("2026-12-24T18:00:00Z");
  assert.equal(cuando("2026-12-24T17:55:00Z", ahora), "hace 5 min");
  assert.equal(cuando("2026-12-24T15:00:00Z", ahora), "hace 3 h");
  assert.equal(new URL(enlaceClaude("https://www.machea.co/crm/api/mcp")).searchParams.get("connectorUrl"), "https://www.machea.co/crm/api/mcp");
});
