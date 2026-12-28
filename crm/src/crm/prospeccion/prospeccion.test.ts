import assert from "node:assert/strict";
import test from "node:test";
import { telefonoDeCamila } from "./camila";
import type { ProspectoVista } from "./datos";
import { agrupar, asociar, deHoja, leerFila, type ProspectoNuevo } from "./importar";
import { claveDeEmpresa, dominioDe, telefonoLimpio, telefonosDe, urlLimpia } from "./limpieza";
import { MAX_INVITACION, mensajesDe } from "./mensajes";
import { avanzar, diaHabil, esDiaDeContacto, pasoInicial, PASOS, puedeWhatsapp, repartirDias, type Situacion } from "./secuencia";
import { nombreDeVista } from "./ui/vistas-guardadas";
import { ciudadesDe, contar, filtrar, porContactar, sePuedeLanzar, SIN_FILTROS, type Filtros } from "./vista";

const TODO = { correo: true, llamada: true };
const inicio: Situacion = { estado: "sin_empezar", paso: 0, proximoEn: "2026-12-29", noContactar: false };

test("no se contacta el 31 de diciembre, el 1 de enero, los festivos ni los fines de semana", () => {
  for (const f of ["2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-11"]) assert.equal(esDiaDeContacto(f), false, f);
  assert.equal(esDiaDeContacto("2026-12-30"), true);
  assert.equal(diaHabil("2026-12-31"), "2027-01-04");
});

test("la secuencia va de LinkedIn a correo y a llamada, y al final queda sin respuesta", () => {
  let s = avanzar(inicio, "linkedin", "enviado", TODO, "2026-12-29");
  assert.deepEqual([s.estado, PASOS[s.paso]!.titulo, s.proximoEn], ["en_secuencia", "Seguimiento", "2027-01-04"]);
  s = avanzar(s, "linkedin", "enviado", TODO, "2027-01-04");
  assert.deepEqual([PASOS[s.paso]!.canal, s.proximoEn], ["correo", "2027-01-07"]);
  s = avanzar(s, "correo", "enviado", TODO, "2027-01-07");
  assert.deepEqual([PASOS[s.paso]!.canal, s.proximoEn], ["llamada", "2027-01-12"]);
  s = avanzar(s, "llamada", "no_contesto", TODO, "2027-01-12");
  assert.deepEqual([PASOS[s.paso]!.titulo, s.proximoEn], ["Segunda llamada", "2027-01-14"]);
  s = avanzar(s, "llamada", "no_contesto", TODO, "2027-01-14");
  assert.deepEqual([s.estado, s.proximoEn], ["sin_respuesta", null]);
});

test("se salta el canal del que no hay datos", () => {
  const s = avanzar({ ...inicio, paso: 1, estado: "en_secuencia" }, "linkedin", "enviado", { correo: false, llamada: true }, "2027-01-04");
  assert.equal(PASOS[s.paso]!.canal, "llamada");
  assert.equal(avanzar({ ...inicio, paso: 1 }, "linkedin", "enviado", { correo: false, llamada: false }, "2027-01-04").estado, "sin_respuesta");
});

test("si se llama antes de tiempo, la secuencia no vuelve a pedir lo anterior", () => {
  const s = avanzar(inicio, "llamada", "no_contesto", TODO, "2027-01-04");
  assert.equal(PASOS[s.paso]!.titulo, "Segunda llamada");
});

test("si responde, pide que no lo contacten o no le interesa, la secuencia se detiene", () => {
  assert.equal(avanzar(inicio, "correo", "respondio", TODO, "2027-01-04").estado, "respondio");
  const s = avanzar(inicio, "correo", "no_contactar", TODO, "2027-01-04");
  assert.deepEqual([s.noContactar, s.proximoEn], [true, null]);
  assert.equal(avanzar(inicio, "correo", "no_interesa", TODO, "2027-01-04").proximoEn, null);
  assert.equal(avanzar({ ...inicio, estado: "respondio" }, "correo", "enviado", TODO, "2027-01-04").estado, "respondio");
  assert.equal(avanzar({ ...inicio, estado: "demo" }, "correo", "enviado", TODO, "2027-01-04").estado, "demo");
});

test("reparte en días hábiles", () => {
  assert.deepEqual(repartirDias(5, 2, "2026-12-30"), ["2026-12-30", "2026-12-30", "2027-01-04", "2027-01-04", "2027-01-05"]);
});

test("WhatsApp nunca en frío", () => {
  assert.equal(puedeWhatsapp({ estado: "en_secuencia", visitada: false }), false);
  assert.equal(puedeWhatsapp({ estado: "respondio", visitada: false }), true);
  assert.equal(puedeWhatsapp({ estado: "sin_empezar", visitada: true }), true);
});

test("limpia teléfonos: quita los de relleno y los que no existen en Colombia", () => {
  assert.equal(telefonoLimpio("+57 311 555 0147"), "3115550147");
  assert.equal(telefonoLimpio("+57 601 555 0170 ext. 0341"), "6015550170");
  for (const malo of ["57 310 2345678", "3055555555", "3299859726", "3076614987", "123"]) assert.equal(telefonoLimpio(malo), null, malo);
  assert.deepEqual(telefonosDe("+57 601 555 0123 / +57 333 555 0142"), ["6015550123", "3335550142"]);
});

test("la misma empresa escrita distinto da la misma clave", () => {
  assert.equal(claveDeEmpresa("ARENAS INMOBILIARIA S.A.S."), claveDeEmpresa("Arenas Inmobiliaria"));
  assert.equal(claveDeEmpresa("Ospinas & Cía. S.A."), claveDeEmpresa("Ospinas y Cia"));
  assert.notEqual(claveDeEmpresa("Sala Inmobiliaria"), claveDeEmpresa("Inmobiliaria"));
  assert.equal(dominioDe("www.marval.com.co"), "marval.com.co");
  assert.equal(dominioDe("https://www.facebook.com/x"), null);
  assert.equal(urlLimpia("javascript:alert(1)"), null);
  assert.equal(urlLimpia("Ver empresa"), null);
});

test("encuentra los títulos aunque haya filas de presentación encima", () => {
  const r = deHoja([["MACHEA | Directorio"], ["200 rutas"], [], [null, "Empresa", "Nombre", "Cargo publicado / objetivo", "PBX / WhatsApp empresa"], [null, "Marval", "Por identificar", "Dirección comercial", "+57 601 555 0123"]]);
  assert.ok(!("error" in r));
  const p = leerFila(r.filas[0]!, asociar(r.columnas)) as ProspectoNuevo;
  assert.deepEqual([p.nombre, p.telefonos, p.personas], ["Marval", ["6015550123"], []]);
  assert.ok("error" in deHoja([["Hola"], ["x"]]));
});

test("reconoce lo que exporta Apollo", () => {
  const columnas = ["First Name", "Last Name", "Title", "Company Name", "Email", "Person Linkedin Url", "Website", "Company Linkedin Url", "Corporate Phone", "City"];
  const m = asociar(columnas);
  const p = leerFila({ "First Name": "Ana", "Last Name": "Ruiz", Title: "Gerente", "Company Name": "Casa Uno", Email: "ana@casauno.co", "Person Linkedin Url": "http://www.linkedin.com/in/ana", Website: "casauno.co", "Company Linkedin Url": "", "Corporate Phone": "+57 601 555 0123", City: "Bogotá" }, m) as ProspectoNuevo;
  assert.deepEqual([p.nombre, p.personas[0]?.nombre, p.personas[0]?.correo, p.personas[0]?.linkedin, p.dominio], ["Casa Uno", "Ana Ruiz", "ana@casauno.co", "https://www.linkedin.com/in/ana", "casauno.co"]);
});

test("varias filas de la misma empresa quedan en una con sus personas", () => {
  const fila = (Empresa: string, Persona: string) => leerFila({ Empresa, Persona }, asociar(["Empresa", "Persona"])) as ProspectoNuevo;
  const r = agrupar([fila("Marval S.A.", "Ana"), fila("MARVAL", "Luis"), fila("Marval", "Ana"), fila("Otra", "")]);
  assert.deepEqual(r.map((p) => [p.nombre, p.personas.length]), [["Marval S.A.", 2], ["Otra", 0]]);
});

test("los mensajes salen completos y la invitación cabe en LinkedIn", () => {
  const d = { nombre: null, empresa: "Constructora Hábitat de los Andes", constructora: true, yo: "Rafael Movil" };
  for (const c of ["linkedin", "correo", "llamada", "whatsapp"] as const) for (const m of mensajesDe(c, d)) assert.doesNotMatch(m.texto, /\{\{|undefined|null/);
  assert.ok(mensajesDe("linkedin", { ...d, nombre: "María Fernanda" })[0]!.texto.length <= MAX_INVITACION);
  for (const m of mensajesDe("correo", d)) assert.match(m.texto, /no le escriba más/);
});

test("los iconos de una página salen del más grande al más pequeño y solo por https", async () => {
  const { iconosDe } = await import("./logo");
  const html = `<link rel="icon" href="/a.png" sizes="32x32"><link rel='apple-touch-icon' href="http://x.example/b.png"><link rel="mask-icon" href="/c.svg"><link rel="stylesheet" href="/d.css"><link rel=icon href="data:image/png;base64,AA">`;
  assert.deepEqual(iconosDe(html, "https://empresa.example/inicio"), ["https://x.example/b.png", "https://empresa.example/a.png"]);
});

test("empieza por LinkedIn si sabemos con quién hablar; si no, por correo; si no, llamando", () => {
  const canal = (linkedin: boolean, correo: boolean, llamada: boolean) => {
    const i = pasoInicial({ linkedin, correo, llamada });
    return i === null ? null : PASOS[i]!.canal;
  };
  assert.deepEqual([canal(true, true, true), canal(false, true, true), canal(false, false, true), canal(false, false, false)], ["linkedin", "correo", "llamada", null]);
});

const empresa = (x: Partial<ProspectoVista>): ProspectoVista => ({ id: x.nombre ?? "x", nombre: "x", tipo: "inmobiliaria", ciudad: null, sitioWeb: null, linkedin: null, telefonos: [], correos: [], prioridad: "C", puntaje: null, porque: null, proyecto: null, notas: null, fuente: null, estado: "sin_empezar", paso: 0, proximoEn: null, ultimoContactoEn: null, noContactar: false, conCamila: false, propietarioId: null, visitada: false, canales: [], conLogo: false, personas: [], lead: null, ...x });

test("los filtros se combinan, la ciudad doble cuenta en las dos y las vistas dicen por dónde sigue", () => {
  const ana = { id: "1", nombre: "Ana Peña", cargo: "Gerente comercial", correo: null, telefono: null, linkedin: "https://www.linkedin.com/in/ana" };
  const lista = [
    empresa({ nombre: "Uno", ciudad: "Bogotá / Medellín", personas: [ana], telefonos: ["6015550123"], fuente: "Base ICP + Lista de Rafael" }),
    empresa({ nombre: "Dos", ciudad: "Medellín", correos: ["a@dos.example"], telefonos: ["3115550147"], prioridad: "A" }),
    empresa({ nombre: "Tres", ciudad: "Cali", telefonos: ["3115550148"], estado: "en_secuencia", paso: 3, proximoEn: "2027-01-04", conCamila: true }),
    empresa({ nombre: "Cuatro", ciudad: "Medellín", correos: ["a@cuatro.example"], noContactar: true }),
  ];
  const nombres = (f: Partial<Filtros>) => filtrar(lista, { ...SIN_FILTROS, ...f }, "2027-01-05").map((p) => p.nombre);
  assert.deepEqual(nombres({ ciudad: "Medellín" }), ["Uno", "Dos", "Cuatro"]);
  assert.deepEqual(nombres({ ciudad: "Medellín", vista: "correo" }), ["Dos"]);
  assert.deepEqual([nombres({ vista: "linkedin" }), nombres({ vista: "llamada" }), nombres({ vista: "camila" }), nombres({ vista: "hoy" })], [["Uno"], ["Tres"], ["Tres"], []]);
  assert.deepEqual([nombres({ q: "gerente pena" }), nombres({ datos: "fijo" }), nombres({ fuente: "Lista de Rafael" }), nombres({ estado: "no_contactar" })], [["Uno"], ["Uno"], ["Uno"], ["Cuatro"]]);
  assert.deepEqual(nombres({ orden: "nombre" }), ["Cuatro", "Dos", "Tres", "Uno"]);
  assert.deepEqual(contar(lista, ciudadesDe).slice(0, 2), [{ valor: "Medellín", n: 3 }, { valor: "Bogotá", n: 1 }]);
});

test("solo se lanza por un canal a quien se puede contactar por ahí", () => {
  const con = empresa({ telefonos: ["6015550123"], correos: ["a@a.example"] });
  assert.deepEqual([sePuedeLanzar(con, "llamada"), sePuedeLanzar(con, "correo"), sePuedeLanzar(con, "linkedin"), porContactar(con)], [true, true, false, true]);
  for (const x of [{ noContactar: true }, { conCamila: true }, { estado: "respondio" }, { estado: "no_interesa" }, { telefonos: [] }]) assert.equal(sePuedeLanzar({ ...con, ...x }, "llamada"), false);
  assert.equal(porContactar({ ...con, conCamila: true }), false);
});

test("la vista guardada se llama como lo que se filtró", () => {
  assert.equal(nombreDeVista({ ...SIN_FILTROS, vista: "por_contactar", ciudad: "Bogotá", prioridad: "A", quien: "u-1" }, () => "Rafael"), "Por contactar · Bogotá · Prioridad A · Rafael");
});

test("Camila llama al celular de la empresa si lo hay", () => {
  assert.equal(telefonoDeCamila(["6015550123", "3115550147"]), "3115550147");
  assert.equal(telefonoDeCamila(["6015550123"]), "6015550123");
  assert.equal(telefonoDeCamila([]), null);
});
