import { z } from "zod";
import { puede } from "@/auth/permisos";
import type { Usuario } from "@/db/contexto";
import { fechaLocal, sumarDias } from "../../fechas";
import { obtenerObjeto } from "../../objetos";
import { eliminarRegistros } from "../../servidor/acciones";
import { ejecutarInforme, listaInformes, obtenerConfiguracion, type DefInforme } from "../../servidor/consultas";
import { datosMiDia, resumenPanel } from "../../servidor/panel";
import { guardarInforme } from "../../servidor/sistema";
import { ConVista, corto, definir, elegir, ErrorHerramienta, exigir, lineas, ref, type Hecho, type HerramientaMachi, type Tarjeta } from "../nucleo";
import { diaEnPalabras } from "../palabras";
import { Cosa } from "../privacidad";
import type { Vista } from "../tipos";

type Reporte = Extract<Vista, { tipo: "reporte" }>;
const pct = (n: number | null) => (n === null ? "Sin datos" : `${n} %`);
const demora = (m: number | null) => (m === null ? "Sin datos" : m < 60 ? `${Math.round(m)} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} días`);
const contra = (ahora: number | null, antes: number | null, como: string, dicho: string, menosEsMejor = false) => {
  if (ahora === null || antes === null) return {};
  const sube = ahora === antes ? null : ahora > antes !== menosEsMejor;
  return { antes: `${sube === null ? "Igual" : sube ? "Mejor" : "Peor"} que ${como} (${dicho})`, sube };
};
const etiquetaEstado = (v: string) => obtenerObjeto("candidatos")!.campos.find((c) => c.nombre === "estado")!.opciones!.find((o) => o.valor === v)?.etiqueta ?? v;

/** El reporte del periodo: el de toda la empresa si la persona la ve completa; si no, el de su semana. */
export async function reporteDe(u: Usuario, dias: 7 | 30 | 90 = 7): Promise<Reporte> {
  const { slaMinutos } = await obtenerConfiguracion();
  const hoy = fechaLocal();
  if (!puede(u.rol, "ver_todo")) {
    const { semana: s, totalPorContactar } = await datosMiDia(u.id, slaMinutos);
    return {
      tipo: "reporte",
      titulo: "Tu semana",
      periodo: "Últimos 7 días, solo tus leads",
      cifras: [
        { etiqueta: "Leads recibidos", valor: String(s.recibidos) },
        { etiqueta: "Contactados", valor: String(s.contactados) },
        { etiqueta: "Citas", valor: String(s.citas) },
        { etiqueta: "Tu demora típica", valor: demora(s.medianaMin) },
        { etiqueta: "Contactados a tiempo", valor: pct(s.enTiempoPct) },
        { etiqueta: "Esperando ahora", valor: String(totalPorContactar) },
      ],
      graficas: [],
    };
  }
  const r = await resumenPanel(dias, slaMinutos);
  const como = dias === 7 ? "la semana anterior" : `los ${dias} días anteriores`;
  const graficas: Reporte["graficas"] = [
    { titulo: "Leads que llegaron", tipo: "columnas", datos: r.serie.map((x) => ({ etiqueta: `${Number(x.dia.slice(8))}/${Number(x.dia.slice(5, 7))}`, valor: x.total })) },
    { titulo: "De dónde llegaron", tipo: "barras", datos: r.porFuente.slice(0, 8).map((x) => ({ etiqueta: x.nombre ?? "Sin identificar", valor: x.total })) },
    { titulo: "En qué van", tipo: "barras", datos: r.embudo.map((x) => ({ etiqueta: etiquetaEstado(x.estado), valor: x.total })) },
  ];
  return {
    tipo: "reporte",
    titulo: dias === 7 ? "Reporte de la semana" : `Reporte de ${dias} días`,
    periodo: `Del ${diaEnPalabras(sumarDias(hoy, 1 - dias))} al ${diaEnPalabras(hoy)}`,
    cifras: [
      { etiqueta: "Leads nuevos", valor: String(r.nuevos), ...contra(r.nuevos, r.nuevosAntes, como, String(r.nuevosAntes)) },
      { etiqueta: "Citas", valor: String(r.citas), ...contra(r.citas, r.citasAntes, como, String(r.citasAntes)) },
      { etiqueta: "Contactados a tiempo", valor: pct(r.pctEnTiempo), ...contra(r.pctEnTiempo, r.pctEnTiempoAntes, como, pct(r.pctEnTiempoAntes)) },
      { etiqueta: "Demora típica en llamar", valor: demora(r.medianaMin), ...contra(r.medianaMin, r.medianaMinAntes, como, demora(r.medianaMinAntes), true) },
      { etiqueta: "Calientes sin cerrar", valor: String(r.calientesAbiertos) },
      { etiqueta: "Esperando llamada", valor: String(r.totalAtrasados) },
    ],
    graficas: graficas.filter((g) => g.datos.some((d) => d.valor > 0)),
    ...(r.porAsesor.length ? { tabla: { columnas: ["Asesor", "Leads", "Contactados", "Citas", "Sin llamar"], filas: r.porAsesor.map((x) => [x.nombre, x.asignados, x.contactados, x.citas, x.atrasados].map(String)) } } : {}),
  };
}

const DE = { leads: "candidatos", oportunidades: "oportunidades", citas: "eventos", tareas: "tareas" } as const;
const POR = {
  leads: { estado: "estado", temperatura: "valoracion", origen: "origen", asesor: "propietarioId", canal: "canalId", mes: "creadoEn" },
  oportunidades: { estado: "etapa", asesor: "propietarioId", mes: "creadoEn", origen: "origen" },
  citas: { asesor: "propietarioId", mes: "inicio" },
  tareas: { estado: "estado", asesor: "propietarioId", mes: "creadoEn" },
} as const satisfies Record<keyof typeof DE, Record<string, string>>;
const POR_TODOS = ["estado", "temperatura", "origen", "asesor", "canal", "mes"] as const;
const entradaGrafica = z.object({
  de: z.enum(Object.keys(DE) as [keyof typeof DE, ...(keyof typeof DE)[]]).default("leads"),
  por: z.enum(POR_TODOS).describe("Cómo se agrupa."),
  grafico: z.enum(["barras", "columnas", "linea", "anillo"]).default("barras"),
});
function definicion(a: z.infer<typeof entradaGrafica>): DefInforme & { nombre: string } {
  const campo = (POR[a.de] as Record<string, string>)[a.por];
  if (!campo || !obtenerObjeto(DE[a.de])?.campos.some((c) => c.nombre === campo)) throw new ErrorHerramienta(`No se puede agrupar ${a.de} por ${a.por}. Opciones: ${Object.keys(POR[a.de]).join(", ")}.`);
  return { nombre: `${a.de[0]!.toUpperCase()}${a.de.slice(1)} por ${a.por}`, objeto: DE[a.de], agruparPor: campo, agregacion: "conteo", campoAgregado: null, filtros: [] };
}
async function vistaDe(nombre: string, d: DefInforme, tipo: string, u: Usuario): Promise<Reporte> {
  const r = await ejecutarInforme(d, u.id);
  const t = (["barras", "columnas", "linea", "anillo"] as const).find((x) => x === tipo) ?? "barras";
  return { tipo: "reporte", titulo: nombre, periodo: puede(u.rol, "ver_todo") ? "Todo lo que hay en el CRM" : "Solo lo tuyo", cifras: [{ etiqueta: r.etiquetaValor === "Número de registros" ? "Total" : r.etiquetaValor, valor: Math.round(r.total).toLocaleString("es-CO") }], graficas: [{ titulo: nombre, tipo: t, esMoneda: r.esMoneda, datos: r.grupos.slice(0, 20).map((g) => ({ etiqueta: g.etiqueta, valor: g.valor })) }] };
}
const paraIA = (v: Reporte) => ({ titulo: v.titulo, periodo: v.periodo, cifras: v.cifras.map((c) => `${c.etiqueta}: ${c.valor}${c.antes ? ` (${c.antes})` : ""}`), graficas: v.graficas.slice(0, 3).map((g) => ({ [g.titulo]: g.datos.filter((d) => d.valor).slice(0, 12).map((d) => `${d.etiqueta}: ${d.valor}`).join("; ") })), nota: "La persona ya ve el reporte completo al lado. Cuéntale en dos o tres líneas lo más importante." });
const buscarInforme = async (pedido: string) => elegir(await listaInformes(), pedido, "informes guardados", (x) => new Cosa("R", x.id, x.nombre));

export const REPORTES: HerramientaMachi[] = [
  definir({
    nombre: "reporte",
    titulo: "Armar el reporte",
    descripcion: "El reporte de la semana (7), del mes (30) o del trimestre (90): leads, citas, demora, canales y asesores, comparado con el periodo anterior. Lo muestra al lado.",
    entrada: z.object({ dias: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(7) }),
    grupo: "reportes",
    async hacer(a, u) {
      const v = await reporteDe(u, a.dias);
      return new ConVista(paraIA(v), v);
    },
  }),
  definir({
    nombre: "grafica",
    titulo: "Hacer una gráfica",
    descripcion: "Cuenta leads, oportunidades, citas o tareas agrupados y muestra la gráfica al lado.",
    entrada: entradaGrafica,
    grupo: "reportes",
    async hacer(a, u) {
      const { nombre, ...d } = definicion(a);
      const v = await vistaDe(nombre, d, a.grafico, u);
      return new ConVista(paraIA(v), v);
    },
  }),
  definir({
    nombre: "ver_informes",
    titulo: "Ver los informes guardados",
    descripcion: "La lista de informes guardados; con `informe`, abre ese al lado.",
    entrada: z.object({ informe: ref("El informe que se quiere abrir", "R").optional() }),
    grupo: "reportes",
    async hacer(a, u) {
      if (!a.informe) return { informes: (await listaInformes()).slice(0, 25).map((x) => ({ informe: new Cosa("R", x.id, x.nombre) })) };
      const i = await buscarInforme(a.informe);
      const v = await vistaDe(i.nombre, i, i.tipoGrafico, u);
      return new ConVista(paraIA(v), v);
    },
  }),
  definir({
    nombre: "guardar_grafica",
    titulo: "Guardar la gráfica",
    descripcion: "Guarda una gráfica como informe, para volver a abrirla cuando quieran.",
    entrada: entradaGrafica.extend({ nombre: corto(120).optional() }),
    grupo: "reportes",
    escribe: true,
    permiso: "informes",
    icono: "BarChart3",
    async preparar(a, u): Promise<Tarjeta> {
      const { nombre, ...d } = definicion(a);
      return { lineas: lineas(["Nombre", a.nombre ?? nombre], ["Muestra", nombre]), vista: await vistaDe(a.nombre ?? nombre, d, a.grafico, u) };
    },
    async hacer(a): Promise<Hecho> {
      const d = definicion(a);
      const nombre = a.nombre ?? d.nombre;
      const r = await exigir(guardarInforme(null, { nombre, objeto: d.objeto, agruparPor: d.agruparPor ?? undefined, agregacion: "conteo", tipoGrafico: a.grafico, filtros: [] }));
      return { mensaje: "Quedó guardado en Análisis.", ...(r.id ? { nuevo: new Cosa("R", r.id, nombre) } : {}), enlace: { texto: "Ver los informes", href: "/ventas/p/analisis" } };
    },
  }),
  definir({
    nombre: "eliminar_informe",
    titulo: "Eliminar un informe",
    descripcion: "Borra un informe guardado. No toca los leads.",
    entrada: z.object({ informe: ref("El informe", "R") }),
    grupo: "reportes",
    escribe: true,
    peligro: true,
    permiso: "informes",
    icono: "Trash2",
    async preparar(a): Promise<Tarjeta> {
      const i = await buscarInforme(a.informe);
      return { args: { informe: i.id }, lineas: lineas(["Informe", i.nombre]), aviso: "No se puede recuperar." };
    },
    async hacer(a): Promise<Hecho> {
      return { mensaje: (await exigir(eliminarRegistros("informes", [(await buscarInforme(a.informe)).id]))).mensaje };
    },
  }),
];
