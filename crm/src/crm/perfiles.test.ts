import assert from "node:assert/strict";
import test from "node:test";
import { navMasHerramientas } from "./apps";
import { PERFILES, type PerfilId } from "./perfiles";

/** La versión simplificada del CRM: solo estas secciones en la barra lateral, para cualquier tipo de empresa. */
const BARRA = ["inicio", "machi", "leads", "citas", "formularios", "canales", "conexiones", "configuracion"];
/** Machea tiene además Prospección: las empresas a las que les quiere vender. */
const BARRA_DE: Record<PerfilId, string[]> = { inmobiliaria: BARRA, constructora: BARRA, machea: ["inicio", "machi", "prospeccion", ...BARRA.slice(2)] };
const QUITADOS = ["automatizacion", "analisis", "negocios", "proyectos", "inmuebles"];
/** Adónde pueden llevar los accesos rápidos del inicio: a leads, al calendario o a los formularios, nada que no tenga botón. */
const DESTINOS_DEL_INICIO = ["/ventas/o/candidatos", "/ventas/p/calendario", "/formularios", "/prospeccion"];

const perfiles = Object.keys(PERFILES) as PerfilId[];

for (const id of perfiles) {
  test(`la barra lateral de ${id} solo tiene inicio, leads, citas, formularios, canales, conexiones y configuración`, () => {
    assert.deepEqual(
      PERFILES[id].nav.map((e) => e.id),
      BARRA_DE[id],
    );
  });

  test(`la barra de ${id} no trae lo que se quitó`, () => {
    const ids = PERFILES[id].nav.map((e) => e.id);
    for (const q of QUITADOS) assert.ok(!ids.includes(q), `${id} todavía muestra «${q}»`);
  });

  test(`los accesos rápidos del inicio de ${id} no llevan a secciones sin botón`, () => {
    for (const a of PERFILES[id].inicio.acciones) {
      assert.ok(
        DESTINOS_DEL_INICIO.some((d) => a.href.startsWith(d)),
        `«${a.etiqueta}» lleva a ${a.href}, que ya no está en la barra`,
      );
    }
  });

  // Formularios es el corazón del producto: Santiago pidió que NUNCA se quite ("por nada del mundo").
  test(`Formularios es esencial: ${id} lo tiene en la barra y como acceso rápido del inicio`, () => {
    const enBarra = PERFILES[id].nav.find((e) => e.id === "formularios");
    assert.equal(enBarra?.href, "/formularios", `a ${id} le falta el botón de Formularios en la barra`);
    assert.ok(
      PERFILES[id].inicio.acciones.some((a) => a.href === "/formularios"),
      `a ${id} le falta el acceso rápido a Formularios en el inicio`,
    );
  });
}

test("el botón de configuración lleva a /configuracion", () => {
  for (const id of perfiles) {
    const e = PERFILES[id].nav.find((n) => n.id === "configuracion");
    assert.equal(e?.href, "/configuracion", id);
    // El equipo y el consumo se abren desde Configuración: sus páginas también la dejan marcada.
    assert.deepEqual(e?.prefijos, ["/configuracion", "/equipo", "/consumo", "/contrato"], id);
  }
});

test("la agenda se llama igual para todo tipo de empresa", () => {
  const etiqueta = (id: PerfilId) => PERFILES[id].nav.find((n) => n.id === "citas")?.etiqueta;
  assert.equal(etiqueta("inmobiliaria"), "Agenda");
  assert.equal(etiqueta("constructora"), "Agenda");
  assert.equal(etiqueta("machea"), "Agenda");
});

test("no queda el bloque «Más herramientas»: por ahí se volvía a Análisis, Negocios y Proyectos", () => {
  assert.equal(navMasHerramientas.length, 0);
});
