import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { JS_VISITA, type MacheaVisita } from "./visita";

// El script que corre en el navegador de quien visita, sobre una página de mentira: nada de Meta sin que la persona acepte.
const PIXEL = "1234567890123456";

interface Elemento {
  tag: string;
  textContent: string;
  src?: string;
  style: { cssText: string };
  hijos: Elemento[];
  al: Record<string, () => void>;
  quitado: boolean;
  appendChild(h: Elemento): void;
  addEventListener(n: string, f: () => void): void;
  setAttribute(): void;
  remove(): void;
  parentNode?: { insertBefore(n: Elemento): void };
}

function pagina(guardado = new Map<string, string>(), busqueda = "", fbqPrevio?: unknown) {
  const creados: Elemento[] = [];
  const nuevo = (tag: string): Elemento => {
    const e: Elemento = {
      tag, textContent: "", style: { cssText: "" }, hijos: [], al: {}, quitado: false,
      appendChild: (h) => void e.hijos.push(h),
      addEventListener: (n, f) => void (e.al[n] = f),
      setAttribute: () => {},
      remove: () => void (e.quitado = true),
    };
    creados.push(e);
    return e;
  };
  const cargados: string[] = [];
  const body = nuevo("body");
  const primerScript = nuevo("script");
  primerScript.parentNode = { insertBefore: (n) => void cargados.push(n.src ?? "") };
  const document = { cookie: "", referrer: "", body, createElement: nuevo, getElementsByTagName: () => [primerScript], addEventListener: () => {} };
  const window: Record<string, unknown> = {
    location: { search: busqueda, origin: "https://www.machea.co", pathname: "/f/aurora" },
    localStorage: { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) },
    ...(fbqPrevio ? { fbq: fbqPrevio } : {}),
  };
  runInNewContext(JS_VISITA, { window, document, URLSearchParams });
  const V = window.MacheaVisita as MacheaVisita;
  const texto = (e: Elemento): string => e.textContent + e.hijos.map(texto).join(" ");
  const avisos = () => body.hijos.filter((h) => !h.quitado);
  const boton = (nombre: string) => creados.find((e) => e.tag === "button" && e.textContent === nombre)!;
  // Array.from fuera del contexto del script: así los arreglos son de este lado y se pueden comparar.
  const aMeta = () => Array.from((window.fbq as { queue?: ArrayLike<unknown>[] } | undefined)?.queue ?? [], (a) => Array.from(a, String).join(" "));
  return { V, cargados, avisos, texto: () => avisos().map(texto).join(" "), boton, aMeta, guardado };
}

test("sin respuesta no se carga nada de Meta: se pregunta, y quien envía así queda sin permiso", () => {
  const p = pagina(new Map(), "?utm_source=facebook");
  p.V.leer("aurora");
  p.V.pixel(PIXEL, "Aurora");
  assert.deepEqual(p.cargados, [], "ninguna petición a Meta");
  assert.equal(p.avisos().length, 1);
  assert.match(p.texto(), /Aurora/);
  assert.match(p.texto(), /píxel de Meta/);
  assert.equal(p.V.leer("aurora").acepta_pixel, "no");
  assert.equal(p.V.leer("aurora").utm_source, "facebook", "de qué anuncio vino se sigue sabiendo dentro de la página");
  p.V.lead(PIXEL, "ev-1");
  assert.deepEqual(p.aMeta(), []);
  p.V.pixel(PIXEL, "Aurora");
  assert.equal(p.avisos().length, 1, "no se apilan avisos");
});

test("aceptar carga el píxel una vez, lo recuerda y deja avisar el Lead", () => {
  const guardado = new Map<string, string>();
  const p = pagina(guardado);
  p.V.pixel(PIXEL, "Aurora");
  p.boton("Aceptar").al.click!();
  assert.equal(p.avisos().length, 0);
  assert.deepEqual(p.cargados, ["https://connect.facebook.net/en_US/fbevents.js"]);
  assert.deepEqual(p.aMeta(), [`init ${PIXEL}`, `trackSingle ${PIXEL} PageView`]);
  assert.equal(p.V.leer("aurora").acepta_pixel, "si");
  p.V.lead(PIXEL, "ev-1");
  assert.equal(p.aMeta().length, 3);

  const otra = pagina(guardado);
  otra.V.pixel(PIXEL, "Aurora");
  assert.equal(otra.avisos().length, 0, "ya contestó");
  assert.equal(otra.cargados.length, 1);
});

test("rechazar no carga nada, no vuelve a preguntar y vale para ese píxel solamente", () => {
  const guardado = new Map<string, string>();
  const p = pagina(guardado);
  p.V.pixel(PIXEL, "Aurora");
  p.boton("Rechazar").al.click!();
  p.V.lead(PIXEL, "ev-1");
  assert.deepEqual([p.cargados, p.aMeta(), p.avisos().length], [[], [], 0]);
  assert.equal(p.V.leer("aurora").acepta_pixel, "no");

  const otra = pagina(guardado);
  otra.V.pixel(PIXEL, "Aurora");
  assert.deepEqual([otra.avisos().length, otra.cargados.length], [0, 0]);
  const deOtraEmpresa = pagina(guardado);
  deOtraEmpresa.V.pixel("9999999999999999", "Otra");
  assert.equal(deOtraEmpresa.avisos().length, 1, "cada empresa pide el suyo");
});

test("sin píxel, o con el píxel que el sitio ya cargó por su cuenta, no se pregunta nada", () => {
  const sin = pagina();
  sin.V.pixel(null);
  assert.equal(sin.avisos().length, 0);
  assert.equal(sin.V.leer("aurora").acepta_pixel, undefined);

  const llamadas: unknown[][] = [];
  const fbq = Object.assign((...a: unknown[]) => void llamadas.push(a), { getState: () => ({ pixels: [{ id: PIXEL }] }) });
  const suyo = pagina(new Map(), "", fbq);
  suyo.V.pixel(PIXEL, "Aurora");
  assert.equal(suyo.avisos().length, 0, "su sitio ya pidió su propio consentimiento");
  assert.equal(suyo.V.leer("v1").acepta_pixel, undefined);
  suyo.V.lead(PIXEL, "ev-1");
  assert.equal(llamadas.length, 1);
});

test("ver un proyecto espera la respuesta: sale al aceptar, después del PageView, y nunca si rechazó", () => {
  const p = pagina();
  p.V.pixel(PIXEL, "Aurora");
  p.V.vio(PIXEL, "suba-park", "Suba Park");
  assert.deepEqual(p.aMeta(), []);
  p.boton("Aceptar").al.click!();
  assert.deepEqual(p.aMeta().map((x) => x.replace(" [object Object]", "")), [`init ${PIXEL}`, `trackSingle ${PIXEL} PageView`, `trackSingle ${PIXEL} ViewContent`]);

  const no = pagina();
  no.V.pixel(PIXEL, "Aurora");
  no.V.vio(PIXEL, "suba-park", "Suba Park");
  no.boton("Rechazar").al.click!();
  no.V.vio(PIXEL, "suba-park", "Suba Park");
  assert.deepEqual(no.aMeta(), []);
});
