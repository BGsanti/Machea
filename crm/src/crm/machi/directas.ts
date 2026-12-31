import { AvisoMachi, conversar } from "./agente";
import type { Usuario } from "@/db/contexto";
import { sinAcentos } from "../servidor/texto";
import { responderAtajo, responderSinIA, type AtajoId } from "./atajos";
import { temaDe } from "./ayuda";
import { iaEncendida } from "./ia";
import type { Boveda, Pedido, Respuesta } from "./tipos";

/**
 * Lo que se pregunta todos los días y siempre se contesta igual: sale del CRM al instante, sin IA, sin créditos y sin inventar.
 * Solo frases completas: ante la duda, que conteste la IA.
 */
const limpia = (t: string) =>
  sinAcentos(t)
    .replace(/[¿?¡!.,;:«»"]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(hola|oye|buenas|machi|porfa|por favor|y) (?=\S)/, "")
    .replace(/ (por favor|porfa|porfavor|gracias|machi)$/, "");

const FRASES: [RegExp, AtajoId][] = [
  [/^((quiero|necesito|vamos a|ayudame a) )?(empezar|comenzar|arrancar) (de|desde) (0|cero)( (que|por donde) .{0,30})?$/, "empezar"],
  [/^(por donde (empiezo|comienzo|arranco)|que (tengo que|debo|hay que) hacer primero|que me falta (por )?configurar)$/, "empezar"],
  [/^((dame|muestrame|quiero|necesito|hazme|ver) )?((el|un|mi) )?(reporte|informe|resumen) (semanal|de (la|esta|mi) semana)( de (mis|los) leads)?$/, "semana"],
  [/^como (vamos|va|voy) (en )?(la|esta) semana$/, "semana"],
  [/^((quiero|necesito|vamos a) )?llam(ar|emos) a (todos )?(los|mis) (leads|contactos|clientes) nuevos( .{0,30}no (he|hemos) llamado)?$/, "nuevos"],
  [/^((quiero|necesito) )?llamar a todos los (leads|contactos) que son nuevos( y .{0,10}no he llamado)?$/, "nuevos"],
  [/^(que tengo( para| pendiente)? hoy|como va mi dia|(dame )?(el|mi) resumen (del dia|de hoy)|que hago hoy)$/, "hoy"],
  [/^(a quien(es)? (llamo|tengo que llamar|debo llamar)( primero| hoy)?)$/, "llamar"],
];
/** «¿Puede el agente llamar a mis contactos?», «¿y las llamadas con el agente?». No «hazme un agente que llame…». */
const AGENTE = /\b(agentes?|robot|bot|ia|inteligencia artificial)\b/;
const PREGUNTA_AGENTE = /^((el|tu|un|mi) )?((agente|robot|bot|ia)( de voz)? )?(puede|puedes|podria|se puede|es posible|podemos|puedo|que pasa con las llamadas|las llamadas)\b/;
/** «Me gustaría que el robot les marcara a…» también es preguntar si se puede. */
const QUIERE_AGENTE = /^(me gustaria|quisiera|quiero|necesito) que (el|la|un|mi) (agente|robot|bot|ia)( de voz)? (los |las |les |me |lo |la |le )?(llam|marc)\w*/;
const LLAMAR_AQUI = /^((necesito|quiero) llamar .{0,30})?(se puede|puedo|puedes)( hacer)?( llamar)?( .{0,30})? ?(desde )?(aqui|aca|el crm)$/;

export async function respuestaDirecta(pregunta: string, u: Usuario, boveda: Boveda): Promise<Respuesta | null> {
  const t = limpia(pregunta);
  if (/^(hola|buenas|buenos dias|buenas (tardes|noches)|que tal|hey|ola)$/.test(t)) return { texto: "¡Hola! Cuéntame qué necesitas: llamar a tus leads, agendar una cita, un reporte, un flujo… Si no sabes por dónde empezar, escríbeme «empezar de cero».", boveda };
  if (/^(gracias|muchas gracias|mil gracias|listo gracias)$/.test(t)) return { texto: "Con gusto. Aquí estoy si necesitas algo más.", boveda };
  const id = FRASES.find(([e]) => e.test(t))?.[1];
  if (id) return responderAtajo(id, u, boveda);
  if (t.length <= 90 && AGENTE.test(t) && ((/\bllam\w*/.test(t) && PREGUNTA_AGENTE.test(t)) || QUIERE_AGENTE.test(t))) {
    const r = await responderAtajo("nuevos", u, boveda);
    return { ...r, texto: `${temaDe("agentes").texto}\n\n${r.vista ? "Por ahora te dejé en fila a tus leads nuevos, por si quieres empezar." : "¿Te ayudo a escribir el encargo? Dime para qué es el agente."}` };
  }
  if (/\bllamar\b/.test(t) && !/\d{4}|\[/.test(t) && LLAMAR_AQUI.test(t)) return { texto: "Sí. Dame el número o el nombre del lead y te dejo el botón de llamar aquí al lado. Marcas tú, desde tu celular o el programa de llamadas de tu computador. Si es un lead, después me cuentas cómo te fue y lo anoto.", boveda };
  return null;
}

/** Una pregunta escrita: primero lo que ya se sabe, después la IA y, si está apagada, la ayuda. */
export async function contestar(p: Pedido, u: Usuario, paso?: (texto: string) => void): Promise<Respuesta> {
  const directa = await respuestaDirecta(p.pregunta, u, p.boveda);
  if (directa) return directa;
  return iaEncendida() ? conversar(p, u, paso) : responderSinIA(p.pregunta, u, p.boveda);
}
export { AvisoMachi };
