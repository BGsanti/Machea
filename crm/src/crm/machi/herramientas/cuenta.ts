import { z } from "zod";
import { cambiarConexion, reactivarLeads } from "../../conexiones/acciones";
import { conexionesDe } from "../../conexiones/datos";
import { proveedorDe } from "../../conexiones/proveedores";
import { filtroDe, leadsFrios, MAX_REACTIVAR, TEXTO_REACTIVAR } from "../../conexiones/reactivar";
import { consumoDeCreditos } from "../../creditos/datos";
import { esPlan, PLANES, TIPOS, type Tipo } from "../../creditos/tarifas";
import { PERFILES } from "../../perfiles";
import { obtenerConfiguracion } from "../../servidor/consultas";
import { guardarConfiguracion } from "../../servidor/sistema";
import { corto, definir, elegir, ErrorHerramienta, exigir, formData, lineas, ref, varios, type Hecho, type HerramientaMachi, type Tarjeta } from "../nucleo";
import { Cosa } from "../privacidad";
import type { Usuario } from "@/db/contexto";

const VER = { texto: "Ver las conexiones", href: "/conexiones" };
const ESTADOS: Record<string, string> = { activa: "funcionando", pausada: "en pausa", error: "con un problema" };
const conexiones = async (u: Usuario) => (await conexionesDe(u.empresaId)).map((c) => ({ ...c, nombre: proveedorDe(c.proveedor)?.nombre ?? c.proveedor }));
const buscar = async (pedido: string, u: Usuario) => elegir(await conexiones(u), pedido, "conexiones", (x) => new Cosa("Z", x.id, x.nombre));

export const CONEXIONES: HerramientaMachi[] = [
  definir({
    nombre: "ver_conexiones",
    titulo: "Ver las conexiones",
    descripcion: "Los otros CRM conectados, cómo van y cuántos leads han traído.",
    entrada: z.object({}),
    grupo: "conexiones",
    permiso: "importar",
    async hacer(_a, u) {
      return { conexiones: (await conexiones(u)).map((c) => ({ conexion: new Cosa("Z", c.id, c.nombre), con: c.nombre, estado: ESTADOS[c.estado] ?? c.estado, leads: c.leads, ultima_vez: c.ultimaEn, problema: c.ultimoError })) };
    },
  }),
  definir({
    nombre: "cambiar_conexion",
    titulo: "Pausar o reanudar una conexión",
    descripcion: "Pausa una conexión con otro CRM o la vuelve a encender. Conectar uno nuevo o quitarlo se hace en la pantalla Conexiones.",
    entrada: z.object({ conexion: ref("La conexión", "Z"), accion: z.enum(["pausar", "reanudar"]) }),
    grupo: "conexiones",
    escribe: true,
    permiso: "importar",
    icono: "Plug",
    async preparar(a, u): Promise<Tarjeta> {
      const c = await buscar(a.conexion, u);
      return { args: { ...a, conexion: c.id }, titulo: a.accion === "pausar" ? "Pausar una conexión" : "Reanudar una conexión", lineas: lineas(["Conexión", c.nombre], ["Leads que ha traído", c.leads]) };
    },
    async hacer(a, u): Promise<Hecho> {
      return { mensaje: (await exigir(cambiarConexion((await buscar(a.conexion, u)).id, a.accion))).mensaje, enlace: VER };
    },
  }),
  definir({
    nombre: "reactivar_leads",
    titulo: "Reactivar leads fríos",
    descripcion: "Reparte los leads que nadie contacta hace rato como tareas de llamada para los asesores. Nadie los llama solo.",
    entrada: z.object({
      dias: z.union([z.literal(30), z.literal(90), z.literal(180), z.literal(365)]).default(90).describe("Hace cuánto nadie los contacta."),
      cuantos: z.number().int().min(1).max(MAX_REACTIVAR).default(50),
      por_dia: z.number().int().min(1).max(80).default(10).describe("Llamadas al día por asesor."),
    }),
    grupo: "conexiones",
    escribe: true,
    permiso: "repartir",
    icono: "RotateCcw",
    casilla: TEXTO_REACTIVAR,
    async preparar(a, u): Promise<Tarjeta> {
      const r = await leadsFrios(u.empresaId, filtroDe({ dias: a.dias }), 5);
      if (!r.total) throw new ErrorHerramienta("No hay leads para reactivar con ese filtro.");
      const van = Math.min(a.cuantos, r.total);
      return { lineas: lineas(["Sin contacto hace", `Más de ${a.dias} días`], ["Leads", `${van} de ${r.total}: ${varios(r.filas.map((l) => l.nombre), 3)}`], ["Por asesor", `${a.por_dia} al día`]), aviso: "Quedan como tareas de llamada, solo en días y horas en que la ley deja llamar. No incluye a quien pidió no ser contactado." };
    },
    async hacer(a): Promise<Hecho> {
      // Aquí solo se llega con la casilla marcada: confirmar.ts lo revisa.
      return { mensaje: (await exigir(reactivarLeads({ dias: a.dias, de: "todos", cuantos: a.cuantos, porDia: a.por_dia, autoriza: true }))).mensaje, enlace: { texto: "Ver las tareas", href: "/ventas/o/tareas" } };
    },
  }),
];

const MONEDAS = ["COP", "USD", "EUR", "MXN"] as const;

export const CUENTA: HerramientaMachi[] = [
  definir({
    nombre: "consumo_de_creditos",
    titulo: "Consumo de créditos",
    descripcion: "Cuántos créditos se han gastado este mes, en qué, y cuánto queda del plan.",
    entrada: z.object({}),
    grupo: "cuenta",
    permiso: "configurar",
    async hacer() {
      const c = await consumoDeCreditos();
      return {
        plan: esPlan(c.plan) ? PLANES[c.plan].etiqueta : "sin plan asignado",
        usados: c.saldo.usados,
        tope_del_mes: c.saldo.tope,
        quedan: c.saldo.quedan,
        por_encima_del_tope: c.saldo.excedente,
        a_este_ritmo_cierra_en: c.saldo.proyeccion,
        en_que: Object.entries(c.porTipo).map(([t, x]) => ({ que: TIPOS[t as Tipo].etiqueta, creditos: x.creditos })),
      };
    },
  }),
  definir({
    nombre: "ver_configuracion",
    titulo: "Ver la configuración",
    descripcion: "El nombre, el tipo, la moneda y el país de la empresa.",
    entrada: z.object({}),
    grupo: "cuenta",
    permiso: "configurar",
    async hacer() {
      const c = await obtenerConfiguracion();
      return { empresa: c.nombreEmpresa, tipo: PERFILES[c.perfil as keyof typeof PERFILES]?.etiqueta ?? c.perfil, moneda: c.moneda, pais: c.pais, impuesto_porcentaje: c.impuestoPorcentaje };
    },
  }),
  definir({
    nombre: "cambiar_configuracion",
    titulo: "Cambiar la configuración",
    descripcion: "Cambia el nombre, el tipo, la moneda, el país o el impuesto de la empresa.",
    entrada: z.object({ nombre: corto(120).optional(), tipo: z.enum(["inmobiliaria", "constructora"]).optional(), moneda: z.enum(MONEDAS).optional(), pais: corto(80).optional(), impuesto: z.number().min(0).max(100).optional() }),
    grupo: "cuenta",
    escribe: true,
    permiso: "configurar",
    icono: "Settings",
    async preparar(a): Promise<Tarjeta> {
      const c = await obtenerConfiguracion();
      if (a.tipo && c.perfil === "machea") throw new ErrorHerramienta("El tipo de la empresa de Machea no se cambia desde aquí.");
      const antes = (nuevo: unknown, viejo: unknown) => (nuevo === undefined ? null : `${viejo || "Sin definir"} → ${nuevo}`);
      const cambios = lineas(["Nombre", antes(a.nombre, c.nombreEmpresa)], ["Tipo", antes(a.tipo && PERFILES[a.tipo].etiqueta, PERFILES[c.perfil as keyof typeof PERFILES]?.etiqueta)], ["Moneda", antes(a.moneda, c.moneda)], ["País", antes(a.pais, c.pais)], ["Impuesto", antes(a.impuesto === undefined ? undefined : `${a.impuesto} %`, `${Number(c.impuestoPorcentaje)} %`)]);
      if (!cambios.length) throw new ErrorHerramienta("No quedó claro qué cambiar.");
      return { lineas: cambios, aviso: "El cambio es para todo el equipo." };
    },
    async hacer(a): Promise<Hecho> {
      const c = await obtenerConfiguracion();
      if (a.tipo && c.perfil === "machea") throw new ErrorHerramienta("El tipo de la empresa de Machea no se cambia desde aquí.");
      const r = await exigir(guardarConfiguracion(formData({ nombreEmpresa: a.nombre ?? c.nombreEmpresa, moneda: a.moneda ?? c.moneda, pais: a.pais ?? c.pais, impuestoPorcentaje: a.impuesto ?? c.impuestoPorcentaje, ...(a.tipo ? { perfil: a.tipo } : {}) })));
      return { mensaje: r.mensaje, enlace: { texto: "Ver la configuración", href: "/configuracion" } };
    },
  }),
];
