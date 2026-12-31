import { sinAcentos } from "../servidor/texto";
import type { Funcion } from "./ia";
import type { Grupo } from "./nucleo";
import type { Pedido } from "./tipos";

/**
 * Qué acciones se le muestran a la IA en cada pregunta: lo menos posible. El plan gratis deja pasar 8.000 fichas por minuto y cuenta
 * el pedido entero antes de contestar, aunque el comienzo se repita. Si adivinamos mal, la IA pide el tema con `mas_acciones`.
 */
const PALABRAS: Record<Grupo, RegExp> = {
  leads: /\b(asign\w*|pasale|pasaselo|pasar\w*|repart\w*|sin (cita|proximo|asesor|contactar)|varios|todos|todas|borr\w*|elimin\w*|quita\w*|calific\w*|retom\w*|proximo paso|seguimiento|atrasad\w*|pendientes?|filtr\w*|lista|cuantos leads|que leads)\b/,
  agenda: /\b(agend\w*|cita\w*|visita\w*|demo\w*|reunion\w*|calendario|hora\w*|libre\w*|ocupad\w*|cancel\w*|reprogram\w*|mov\w*|mueve\w*|cambia\w* la (cita|hora|fecha)|asistio|no llego|vino|tareas?|pendientes?|complet\w*|hecha|hoy|manana|semana|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/,
  equipo: /\b(equipo|asesor\w*|gerente\w*|invit\w*|rol|roles|acceso|reparto|turnos|usuari\w*|vendedor\w*|quien (lleva|tiene|va|esta)|desactiv\w*|sus leads|leads de)\b/,
  formularios: /\b(formulario\w*|encuesta\w*|pregunta\w*|publica\w*|pausa\w*|borrador|landing)\b/,
  canales: /\b(canal\w*|campana\w*|pauta\w*|inversion\w*|invert\w*|gast\w*|cuesta|costo\w*|portal\w*|metrocuadrado|fincaraiz|facebook|instagram|meta|google|tiktok|valla\w*|de donde|qr|enlace)\b/,
  conexiones: /\b(conex\w*|conect\w*|hubspot|pipedrive|salesforce|zoho|kommo|otro crm|crm anterior|reactiv\w*|frios?|viejos|olvidad\w*|sincroniz\w*)\b/,
  cuenta: /\b(credito\w*|consumo|plan|tope|configur\w*|moneda|impuesto|nombre de la empresa|ajustes)\b/,
  prospeccion: /\b(prospec\w*|empresas?|constructoras?|inmobiliarias?|linkedin|camila|en frio|contactar)\b/,
  agentes: /\b(agentes?|voz|guion|bot|robot|whatsapp automatico|llamadas automaticas)\b/,
  llamadas: /\b(llam\w*|telefon\w*|marca(r|le)?|contest\w*|contactad\w*|sin contactar|whatsapp|mensaje\w*|correo|escrib\w*|redact\w*|historial|hablo|hablamos|converti\w*|compro|cerro|ya es cliente)\b/,
  reportes: /\b(reporte\w*|informe\w*|grafic\w*|estadistic\w*|metric\w*|indicador\w*|numeros|resultados|como (vamos|va el mes|va la semana)|semanal|mensual|cuantos|cuantas|compar\w*)\b/,
  automatizaciones: /\b(flujos?|automatiz\w*|automatic\w*|cada vez que|siempre que|cuando (llegue|entre|un lead|alguien|cambie)|regla\w*|avis(ame|e|en|ar) (cuando|si))\b/,
  proyectos: /\b(proyectos?|catalogo|unidades|precio\w*|torre\w*|logo|marca|colores?|empezar|comenzar|puesta en marcha|mi numero|configurar todo)\b/,
};
/** Las básicas que solo van si la pregunta las nombra, y el tema con el que la IA las puede pedir. Las demás básicas van siempre. */
const BASICAS: Record<string, [RegExp, Grupo]> = {
  resumen_del_dia: [/\b(hoy|mi dia|resumen|pendientes?)\b/, "agenda"],
  crear_lead: [/\b(cre(a|ar|ame|emos)|agreg\w*|anad\w*|nuev[oa]s?|registr\w*|met(e|er|eme)|anot\w*|guard\w*)\b/, "leads"],
  actualizar_lead: [/\b(cambi\w*|actuali\w*|nota|anot\w*|pon(le|lo|la|er)?|marc(alo|ala|ar)|estado|temperatura|calientes?|tibi\w*|fri[oa]s?|interes\w*|no (lo|la|los)? ?(contact|llam|molest)\w*)\b/, "leads"],
  calificar_lead: [/\b(calific\w*|descart\w*|no (le )?(sirve|encaja|alcanza|contesto|contesta|responde)|sirve|retom\w*|seguimiento|presupuesto)\b/, "leads"],
  crear_tarea: [/\b(tareas?|recuerd\w*|recordar\w*|recordatorio|acuerd\w*|pendiente|volver a llamar)\b/, "agenda"],
  agendar_cita: [/\b(agend\w*|cita\w*|visita\w*|demo\w*|reunion\w*|program\w*|separ\w*)\b/, "agenda"],
  marcar_numero: [/\b(llam\w*|marc(a|ar|ale|arle|alo|ala)|telefon\w*|numero)\b|\[t\d/, "llamadas"],
  primeros_pasos: [/\b(empez\w*|empiez\w*|comenz\w*|comienz\w*|arranc\w*|primer\w*|configur\w*|falta)\b/, "cuenta"],
  ayuda: [/^$/, "cuenta"],
};
/** Las básicas de esta pregunta. Si es corta («sí, hazlo»), cuenta también lo último que se habló. */
export function basicaVa(nombre: string, p: Pick<Pedido, "pregunta" | "historial">, pedidos: ReadonlySet<Grupo>): boolean {
  const b = BASICAS[nombre];
  if (!b || pedidos.has(b[1])) return true;
  return b[0].test(sinAcentos([p.pregunta, ...(p.pregunta.length < 40 ? p.historial.slice(-2).map((m) => m.texto) : [])].join(" ")));
}
const GRUPO_DE_FICHA: Partial<Record<string, Grupo>> = { P: "equipo", F: "formularios", K: "canales", G: "canales", E: "agenda", A: "agenda", X: "prospeccion", Z: "conexiones", I: "equipo", U: "automatizaciones", R: "reportes", Y: "proyectos" };

export function gruposDe(p: Pick<Pedido, "pregunta" | "historial">): Grupo[] {
  // La pregunta y lo último que se habló: «sí, publícalo» solo se entiende con lo anterior.
  const previos = p.historial.slice(-3).map((m) => m.texto);
  const de = (t: string) => (Object.keys(PALABRAS) as Grupo[]).filter((g) => PALABRAS[g].test(sinAcentos(t)));
  const fichas = [p.pregunta, ...previos].flatMap((t) => [...t.matchAll(/\[([A-Z])\d{1,3}\]/g)].flatMap((x) => GRUPO_DE_FICHA[x[1]!] ?? []));
  const suyos = [...new Set([...de(p.pregunta), ...fichas])];
  // Con la pregunta clara no hace falta arrastrar temas viejos.
  return suyos.length ? suyos.slice(0, 3) : [...new Set(previos.flatMap(de))].slice(0, 2);
}

const DE_QUE: Record<Grupo, string> = {
  leads: "crear, cambiar, calificar, asignar o borrar",
  agenda: "citas, horas libres, tareas",
  equipo: "personas, roles, reparto",
  formularios: "crear, editar, publicar",
  canales: "de dónde llegan, inversión",
  conexiones: "otros CRM, reactivar viejos",
  cuenta: "créditos, configuración, cómo se usa",
  prospeccion: "empresas por contactar",
  agentes: "encargo de un agente",
  llamadas: "fila para llamar, anotar, mensajes, historial, pasar a cliente",
  reportes: "semana o mes, gráficas, informes",
  automatizaciones: "flujos",
  proyectos: "proyectos, marca",
};
export const MAS_ACCIONES = (temas: Grupo[]): Funcion => ({
  type: "function",
  function: {
    name: "mas_acciones",
    description: `Trae las herramientas que no ves. ${temas.map((g) => `${g}: ${DE_QUE[g]}`).join("; ")}.`,
    parameters: { type: "object", properties: { tema: { type: "string", enum: temas } }, required: ["tema"] },
  },
});
