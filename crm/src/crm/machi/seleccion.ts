import { sinAcentos } from "../servidor/texto";
import type { Funcion } from "./ia";
import type { Grupo } from "./nucleo";
import type { Pedido } from "./tipos";

/**
 * Qué acciones se le muestran a la IA en cada pregunta. Son muchas para mandarlas todas (el plan gratis deja pasar 8.000 fichas por
 * minuto): van las básicas y las de los temas que se nombran. Si adivinamos mal, la IA pide el tema con `mas_acciones`.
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
const GRUPO_DE_FICHA: Partial<Record<string, Grupo>> = { P: "equipo", F: "formularios", K: "canales", G: "canales", E: "agenda", A: "agenda", X: "prospeccion", Z: "conexiones", I: "equipo", U: "automatizaciones", R: "reportes", Y: "proyectos" };

export function gruposDe(p: Pick<Pedido, "pregunta" | "historial">): Grupo[] {
  // La pregunta y lo último que se habló: «sí, publícalo» solo se entiende con lo anterior.
  const previos = p.historial.slice(-3).map((m) => m.texto);
  const de = (t: string) => (Object.keys(PALABRAS) as Grupo[]).filter((g) => PALABRAS[g].test(sinAcentos(t)));
  const fichas = [p.pregunta, ...previos].flatMap((t) => [...t.matchAll(/\[([A-Z])\d{1,3}\]/g)].flatMap((x) => GRUPO_DE_FICHA[x[1]!] ?? []));
  const suyos = [...new Set([...de(p.pregunta), ...fichas])];
  // Con la pregunta clara no hace falta arrastrar temas viejos.
  return suyos.length >= 2 ? suyos.slice(0, 4) : [...new Set([...suyos, ...previos.flatMap(de)])].slice(0, 3);
}

const DE_QUE: Record<Grupo, string> = {
  leads: "filtrar, asignar, eliminar o calificar varios leads, y dejar el próximo paso",
  agenda: "ver, mover o cancelar citas, horas libres, resultados, y tareas",
  equipo: "ver e invitar personas, roles, acceso y reparto de leads",
  formularios: "ver, crear, editar, publicar o eliminar formularios",
  canales: "resultados por canal, canales y su inversión",
  conexiones: "conexiones con otros CRM y reactivar leads viejos",
  cuenta: "créditos y configuración de la empresa",
  prospeccion: "las empresas de Prospección",
  agentes: "preparar el encargo de un agente de voz o WhatsApp",
  llamadas: "armar la lista para llamar, anotar cómo salió una llamada, historial de un lead, redactar un mensaje y pasar un lead a cliente",
  reportes: "reporte de la semana o del mes, gráficas e informes guardados",
  automatizaciones: "ver, crear, encender o apagar flujos automáticos",
  proyectos: "proyectos, colores de la marca y número de la empresa",
};
/** Siempre igual para el mismo rol: así el proveedor reconoce el comienzo del pedido y no lo vuelve a contar. */
export const MAS_ACCIONES = (temas: Grupo[]): Funcion => ({
  type: "function",
  function: {
    name: "mas_acciones",
    description: `Trae más herramientas cuando no ves la que necesitas. Temas: ${temas.map((g) => `${g} (${DE_QUE[g]})`).join("; ")}.`,
    parameters: { type: "object", properties: { tema: { type: "string", enum: temas } }, required: ["tema"] },
  },
});
