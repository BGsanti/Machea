import { count, and, eq, gte } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { conEmpresa } from "@/db/contexto";
import { configuracion, eventosQuiz } from "@/db/esquema";
import { esSlug } from "../catalogo/publico";
import { avisarAdminsDelLead, guardarLead } from "../formularios/lead";
import { normalizarTelefono, partirNombre, type EnvioValido, type RespuestaForm } from "../formularios/validar";
import { esErrorPrueba } from "../servidor/prueba";
import { leerAviso, type AvisoLeido } from "./aviso";
import { codigoEnTexto } from "./clasificar";
import { canalConocido } from "./tipos";

/**
 * Los leads de los portales inmobiliarios: llegan por correo a la empresa, y de ahí al CRM pegando el aviso en la pantalla
 * Canales o con el reenvío automático (ruta /api/captar/<slug>/correo).
 *
 * La persona le dio sus datos al portal, no a Machea: queda anotado así. Por eso estos leads NO se llaman solos ni se
 * mandan a Meta (meta/eventos.ts los salta) mientras la persona no llene un formulario con su autorización.
 */
export const VERSION_AUTORIZACION_PORTAL = "portal-v1";
const TOPE_DIARIO = 300;

export type ResultadoPortal = { ok: true; candidatoId: string; nuevo: boolean } | { ok: false; error: string; estado: number };

/** Guarda un aviso ya leído. `texto`: el original, por si trae el código de un enlace de WhatsApp. */
export async function guardarAviso(empresaId: string, a: AvisoLeido, texto: string, via: "pegado" | "correo"): Promise<ResultadoPortal> {
  const tel = normalizarTelefono(a.telefono ?? "");
  if (!tel) return { ok: false, error: "No encontramos un celular válido en el aviso.", estado: 422 };
  const portal = canalConocido(a.clave);
  const nombrePortal = portal?.nombre ?? "Mensaje pegado";
  const codigo = codigoEnTexto(texto);
  const db = await bd();
  const [dia] = await db.select({ n: count() }).from(eventosQuiz).where(and(eq(eventosQuiz.empresaId, empresaId), eq(eventosQuiz.tipo, "portal"), gte(eventosQuiz.creadoEn, new Date(Date.now() - 24 * 3_600_000))));
  if ((dia?.n ?? 0) >= TOPE_DIARIO) return { ok: false, error: "Hoy ya entraron demasiados avisos.", estado: 429 };

  const partido = partirNombre(a.nombre ?? "Interesado");
  const respuestas: RespuestaForm[] = [];
  if (a.mensaje) respuestas.push({ clave: "mensaje", etiqueta: "Mensaje", valor: a.mensaje });
  const envio: EnvioValido = {
    lead: { nombre: partido.nombre, apellidos: partido.apellidos, telefono: tel.telefono, email: a.correo, compania: null, cargo: null, ciudad: null, interes: a.interes },
    digitos: tel.digitos,
    respuestas,
  };
  try {
    return await conEmpresa(empresaId, async () => {
      const { candidatoId, nuevo } = await guardarLead(empresaId, envio, nombrePortal, {
        entrada: "portal",
        llegada: portal ? `Escribió por ${portal.nombre}.` : "Escribió un mensaje que tu equipo pegó en Canales.",
        canal: portal ? { clave: portal.clave, motivo: `Llegó en un aviso de ${portal.nombre}.` } : null,
        atribucion: codigo ? { mc: codigo } : undefined,
        sinMeta: true,
      });
      await db.insert(eventosQuiz).values({
        empresaId,
        tipo: "portal",
        ipHash: "",
        candidatoId,
        datos: { via, portal: a.clave },
        consentimiento: { version: VERSION_AUTORIZACION_PORTAL, texto: `Datos recogidos por ${nombrePortal}. Autorización por confirmar con la persona.`, aceptadaEn: new Date().toISOString() },
      });
      await avisarAdminsDelLead(empresaId, envio, nombrePortal, candidatoId, nuevo);
      return { ok: true as const, candidatoId, nuevo };
    });
  } catch (e) {
    if (esErrorPrueba(e)) return { ok: false, error: e instanceof Error ? e.message : "La prueba gratis no recibe más leads.", estado: 403 };
    console.error("[canales] no se pudo guardar un aviso:", e);
    return { ok: false, error: "No se pudo guardar. Intenta de nuevo en un momento.", estado: 500 };
  }
}

/** Un correo reenviado automáticamente. Solo entra si es de un portal conocido: el resto del buzón no es asunto del CRM. */
export async function avisoPorCorreo(slug: string, cuerpo: unknown): Promise<ResultadoPortal> {
  if (!esSlug(slug)) return { ok: false, error: "Esta dirección no existe.", estado: 404 };
  const c = (cuerpo && typeof cuerpo === "object" ? cuerpo : {}) as Record<string, unknown>;
  const t = (v: unknown) => (typeof v === "string" ? v : "");
  const texto = t(c.texto);
  if (!texto.trim()) return { ok: false, error: "El correo llegó sin texto.", estado: 400 };
  const db = await bd();
  const [e] = await db.select({ empresaId: configuracion.empresaId }).from(configuracion).where(eq(configuracion.catalogoSlug, slug));
  if (!e) return { ok: false, error: "Esta dirección no existe.", estado: 404 };
  const a = leerAviso({ texto, asunto: t(c.asunto).slice(0, 300), de: t(c.de).slice(0, 300) });
  if (!a.clave) return { ok: false, error: "El correo no es de un portal conocido.", estado: 422 };
  return guardarAviso(e.empresaId, a, texto, "correo");
}

/** El script de Google que la empresa pega en script.google.com con la cuenta que recibe los avisos de los portales. */
export function scriptDeGmail(url: string, sitios: string[]): string {
  return `// Machea: manda a tu CRM los avisos de los portales que llegan a este Gmail.
// 1) Pega esto en script.google.com  2) Ejecuta "instalar" una vez y acepta los permisos.
var URL_CRM = ${JSON.stringify(url)};
var BUSCAR = "from:(${sitios.join(" OR ")}) newer_than:2d -label:Machea";

function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("revisar").timeBased().everyMinutes(5).create();
  revisar();
}

function revisar() {
  var etiqueta = GmailApp.getUserLabelByName("Machea") || GmailApp.createLabel("Machea");
  GmailApp.search(BUSCAR, 0, 20).forEach(function (hilo) {
    var listo = true;
    hilo.getMessages().forEach(function (m) {
      var r = UrlFetchApp.fetch(URL_CRM, {
        method: "post", contentType: "application/json", muteHttpExceptions: true,
        payload: JSON.stringify({ de: m.getFrom(), asunto: m.getSubject(), texto: m.getPlainBody().slice(0, 50000) })
      });
      // Si el CRM falló o está al tope, el correo queda sin etiqueta y se intenta otra vez en 5 minutos.
      if (r.getResponseCode() >= 500 || r.getResponseCode() === 429) listo = false;
    });
    if (listo) hilo.addLabel(etiqueta);
  });
}
`;
}
