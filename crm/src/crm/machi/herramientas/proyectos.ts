import { z } from "zod";
import type { Usuario } from "@/db/contexto";
import { DEFINICION, normalizarNumeroCo, type PasoAlta } from "../../alta/pasos";
import { guardarMarca, traerMarcaDelSitio } from "../../catalogo/servidor";
import { etapasProyecto, tiposVivienda } from "../../opciones";
import { actualizarCampo, guardarRegistro } from "../../servidor/acciones";
import { enviarNumero } from "../../servidor/alta";
import { altaDe } from "../../servidor/alta-bd";
import { obtenerConfiguracion } from "../../servidor/consultas";
import * as repo from "../../servidor/repositorio";
import { corto, definir, elegir, ErrorHerramienta, exigir, formData, lineas, ref, type Hecho, type HerramientaMachi, type Tarjeta } from "../nucleo";
import { Cosa } from "../privacidad";

const proyectosDe = async (u: Usuario) => (await repo.listar("proyectos", { vista: repo.SIN_VISTA, orden: "nombre", direccion: "asc", porPagina: 200, usuarioId: u.id })).filas.map((f) => ({ ...f, id: f.id, nombre: String(f.nombre) }));
const buscar = async (pedido: string, u: Usuario) => elegir(await proyectosDe(u), pedido, "proyectos", (x) => new Cosa("Y", x.id, x.nombre));
const valores = (o: { valor: string }[]) => o.map((x) => x.valor) as [string, ...string[]];
const pesos = (n: unknown) => (n === null || n === undefined || n === "" ? undefined : `$${Number(n).toLocaleString("es-CO")}`);

const datos = {
  ciudad: corto(100).optional(),
  barrio: corto(100).optional(),
  etapa: z.enum(valores(etapasProyecto)).optional(),
  tipoVivienda: z.enum(valores(tiposVivienda)).optional(),
  precioDesde: z.number().min(0).optional().describe("En pesos completos: 280000000."),
  precioHasta: z.number().min(0).optional(),
  unidadesDisponibles: z.number().int().min(0).optional(),
};
const CAMPOS = Object.keys(datos) as (keyof typeof datos)[];
const ETIQUETA: Record<keyof typeof datos, string> = { ciudad: "Ciudad", barrio: "Barrio", etapa: "Etapa", tipoVivienda: "Tipo", precioDesde: "Desde", precioHasta: "Hasta", unidadesDisponibles: "Unidades" };
const mostrar = (k: keyof typeof datos, v: unknown) => (k.startsWith("precio") ? pesos(v) : k === "etapa" ? etapasProyecto.find((o) => o.valor === v)?.etiqueta : k === "tipoVivienda" ? tiposVivienda.find((o) => o.valor === v)?.etiqueta : v);
const suyas = (a: Record<string, unknown>) => CAMPOS.filter((k) => a[k] !== undefined).map((k): [string, unknown] => [ETIQUETA[k], mostrar(k, a[k])]);
const soloDueno = (u: Usuario) => {
  if (u.rol !== "admin") throw new ErrorHerramienta("Eso solo lo puede hacer quien creó la cuenta.");
};

export const PROYECTOS: HerramientaMachi[] = [
  definir({
    nombre: "ver_proyectos",
    titulo: "Ver los proyectos",
    descripcion: "Los proyectos de la empresa con su etapa, precio y unidades.",
    entrada: z.object({}),
    grupo: "proyectos",
    async hacer(_a, u) {
      return { proyectos: (await proyectosDe(u)).slice(0, 30).map((p) => ({ proyecto: new Cosa("Y", p.id, p.nombre), ...Object.fromEntries(CAMPOS.map((k) => [k, mostrar(k, (p as Record<string, unknown>)[k])])), activo: (p as Record<string, unknown>).activo })) };
    },
  }),
  definir({
    nombre: "crear_proyecto",
    titulo: "Crear un proyecto",
    descripcion: "Agrega un proyecto de vivienda. Con el nombre basta.",
    entrada: z.object({ nombre: corto(150), ...datos }),
    grupo: "proyectos",
    escribe: true,
    permiso: "catalogo",
    icono: "HardHat",
    async preparar(a, u): Promise<Tarjeta> {
      if ((await obtenerConfiguracion()).perfil !== "constructora") throw new ErrorHerramienta("Los proyectos son para constructoras. Esta empresa no los usa.");
      if ((await proyectosDe(u)).some((p) => p.nombre.toLowerCase() === a.nombre.toLowerCase())) throw new ErrorHerramienta("Ya hay un proyecto con ese nombre. Ofrece cambiarlo.");
      return { lineas: lineas(["Proyecto", a.nombre], ...suyas(a)) };
    },
    async hacer(a): Promise<Hecho> {
      const r = await exigir(guardarRegistro("proyectos", null, formData({ ...a, etapa: a.etapa ?? "en_construccion", activo: "true" })));
      return { mensaje: "Listo, el proyecto quedó creado.", ...(r.id ? { nuevo: new Cosa("Y", r.id, a.nombre), enlace: { texto: "Ver el proyecto", href: `/ventas/o/proyectos/${r.id}` } } : {}) };
    },
  }),
  definir({
    nombre: "cambiar_proyecto",
    titulo: "Cambiar un proyecto",
    descripcion: "Cambia precio, unidades, etapa u otros datos de un proyecto, o lo saca de la venta con activo=false.",
    entrada: z.object({ proyecto: ref("El proyecto", "Y"), ...datos, activo: z.boolean().optional() }),
    grupo: "proyectos",
    escribe: true,
    permiso: "catalogo",
    icono: "HardHat",
    async preparar(a, u): Promise<Tarjeta> {
      const p = await buscar(a.proyecto, u);
      const cambios = suyas(a);
      if (!cambios.length && a.activo === undefined) throw new ErrorHerramienta("Falta decir qué se cambia.");
      return { args: { ...a, proyecto: p.id }, lineas: lineas(["Proyecto", p.nombre], ...cambios, ["En venta", a.activo === undefined ? undefined : a.activo ? "Sí" : "No"]) };
    },
    async hacer(a, u): Promise<Hecho> {
      const p = await buscar(a.proyecto, u);
      for (const k of [...CAMPOS, "activo"] as const) if (a[k] !== undefined) await exigir(actualizarCampo("proyectos", p.id, k, String(a[k])));
      return { mensaje: "Listo, el proyecto quedó al día.", enlace: { texto: "Ver el proyecto", href: `/ventas/o/proyectos/${p.id}` } };
    },
  }),
  definir({
    nombre: "marca_desde_sitio",
    titulo: "Traer la marca de tu página",
    descripcion: "Saca los colores y el tipo de letra de la página web de la empresa y los pone en sus formularios. Si no tiene página, abre la pantalla «marca».",
    // Suelto: la tarjeta le agrega los colores que la persona vio, para guardar esos y no otros.
    entrada: z.looseObject({ sitio: corto(200).describe("La página web de la empresa.") }),
    grupo: "proyectos",
    escribe: true,
    permiso: "formularios",
    icono: "Palette",
    async preparar(a): Promise<Tarjeta> {
      const m = await exigir(traerMarcaDelSitio(a.sitio));
      if (!m.colores) throw new ErrorHerramienta("No encontré colores en esa página. Abre la pantalla «marca» para elegirlos a mano.");
      return { args: { sitio: a.sitio, colores: m.colores, fuente: m.fuente ?? undefined }, lineas: lineas(["Página", m.sitio ?? a.sitio], ["Principal", m.colores.primario], ["Secundario", m.colores.secundario], ["Acento", m.colores.acento], ["Letra", m.fuente]), aviso: m.logo ? "El logo lo ves y lo guardas en «Tu marca»." : "No encontré el logo: súbelo en «Tu marca»." };
    },
    async hacer(a): Promise<Hecho> {
      const x = a as { sitio: string } & { colores?: Record<string, string>; fuente?: string };
      const colores = x.colores ?? (await exigir(traerMarcaDelSitio(a.sitio))).colores;
      if (!colores) throw new ErrorHerramienta("No encontré colores en esa página.");
      await exigir(guardarMarca(formData({ ...colores, fuente: x.fuente })));
      return { mensaje: "Listo, tus formularios ya usan esos colores.", enlace: { texto: "Ver tu marca", href: "/formularios/marca" } };
    },
  }),
  definir({
    nombre: "puesta_en_marcha",
    titulo: "Ver cómo va la puesta en marcha",
    descripcion: "En qué va el agente de voz, el número y el WhatsApp de la empresa: qué hace Machea y qué le toca a la persona.",
    entrada: z.object({}),
    grupo: "proyectos",
    async hacer(_a, u) {
      const alta = await altaDe(u.empresaId);
      return { pasos: (Object.keys(alta) as PasoAlta[]).map((p) => ({ paso: DEFINICION[p].titulo, estado: alta[p]?.estado, que_falta: alta[p]?.estado === "cliente" ? (DEFINICION[p].queHacer ?? DEFINICION[p].texto) : undefined })) };
    },
  }),
  definir({
    nombre: "dar_numero",
    titulo: "Dar el número de la empresa",
    descripcion: "Registra el número desde el que saldrán las llamadas del agente. Machea lo verifica antes de usarlo.",
    entrada: z.object({ numero: corto(40) }),
    grupo: "proyectos",
    escribe: true,
    permiso: "configurar",
    icono: "Phone",
    async preparar(a, u): Promise<Tarjeta> {
      soloDueno(u);
      if (!normalizarNumeroCo(a.numero)) throw new ErrorHerramienta("No parece un número de Colombia. Pídelo completo.");
      return { lineas: lineas(["Número", a.numero]), aviso: "El equipo de Machea te llamará a ese número para verificarlo." };
    },
    async hacer(a, u): Promise<Hecho> {
      soloDueno(u);
      const r = await enviarNumero(a.numero);
      if (!r.ok) throw new ErrorHerramienta(r.error ?? "No se pudo guardar.");
      return { mensaje: "Listo, Machea lo va a verificar." };
    },
  }),
];
