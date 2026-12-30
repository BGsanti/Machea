import { z } from "zod";
import { borrarCanal, borrarGasto, encenderCanal, guardarCanal, guardarGasto } from "../../canales/acciones";
import { leadsPorCanal, listarCanales } from "../../canales/datos";
import { gastosRecientes } from "../../canales/panel";
import { TIPOS_CANAL, type TipoCanal } from "../../canales/tipos";
import { raizPublica } from "../../conexiones/raiz";
import { corto, definir, elegir, ErrorHerramienta, exigir, fecha, ficha, formData, lineas, plural, ref, type Hecho, type HerramientaMachi, type Tarjeta } from "../nucleo";
import { Cosa } from "../privacidad";
import type { Usuario } from "@/db/contexto";

const VER = { texto: "Ver los canales", href: "/canales" };
const canal = ref("El canal", "K");
const TIPOS = Object.keys(TIPOS_CANAL) as [TipoCanal, ...TipoCanal[]];
const pesos = (n: number) => `$${n.toLocaleString("es-CO")}`;
const buscar = async (pedido: string, u: Usuario) => elegir(await listarCanales(u.empresaId), pedido, "canales", (x) => new Cosa("K", x.id, x.nombre));

export const CANALES: HerramientaMachi[] = [
  definir({
    nombre: "ver_canales",
    titulo: "Ver los canales",
    descripcion: "Los canales por donde llegan leads, si están encendidos, cuántos leads han traído y la inversión anotada.",
    entrada: z.object({}),
    grupo: "canales",
    permiso: "formularios",
    async hacer(_a, u) {
      const [lista, leads, gastos] = await Promise.all([listarCanales(u.empresaId), leadsPorCanal(u.empresaId), gastosRecientes(u.empresaId)]);
      return {
        canales: lista.map((c) => ({ canal: new Cosa("K", c.id, c.nombre), se_llama: c.nombre, tipo: c.tipo, encendido: c.activo, leads: leads.get(c.id) ?? 0, propio: !c.clave })),
        inversiones: gastos.map((g) => ({ inversion: new Cosa("G", g.id, `${g.canal}: ${pesos(g.valor)}`), canal: g.canal, campana: g.campana, desde: g.desde, hasta: g.hasta, valor: pesos(g.valor) })),
      };
    },
  }),
  definir({
    nombre: "crear_canal",
    titulo: "Crear un canal",
    descripcion: "Crea un canal con su propio enlace, para saber qué leads llegan por ahí (una valla, un aliado, un grupo de WhatsApp).",
    entrada: z.object({ nombre: corto(80), tipo: z.enum(TIPOS), whatsapp: corto(30).optional().describe("El celular al que lleva su enlace."), mensaje: corto(300).optional().describe("Con lo que empieza el WhatsApp.") }),
    grupo: "canales",
    escribe: true,
    permiso: "formularios",
    icono: "Share2",
    async preparar(a) {
      return { lineas: lineas(["Nombre", a.nombre], ["Tipo", TIPOS_CANAL[a.tipo].etiqueta], ["WhatsApp", a.whatsapp], ["Mensaje", a.mensaje]) };
    },
    async hacer(a, u): Promise<Hecho> {
      const antes = new Set((await listarCanales(u.empresaId)).map((c) => c.id));
      await exigir(guardarCanal(formData(a)));
      const c = (await listarCanales(u.empresaId)).find((x) => !antes.has(x.id));
      return { mensaje: "Listo, creé el canal. Usa su enlace en ese lugar.", enlace: VER, ...(c ? { nuevo: new Cosa("K", c.id, c.nombre), copiar: { etiqueta: "Copiar su enlace", valor: `${raizPublica()}/r/${c.codigo}` } } : {}) };
    },
  }),
  definir({
    nombre: "editar_canal",
    titulo: "Cambiar un canal",
    descripcion: "Cambia el nombre, el tipo, el WhatsApp o el mensaje de un canal, o lo enciende y lo apaga.",
    entrada: z.object({ canal, nombre: corto(80).optional(), tipo: z.enum(TIPOS).optional(), whatsapp: corto(30).optional(), mensaje: corto(300).optional(), encendido: z.boolean().optional() }),
    grupo: "canales",
    escribe: true,
    permiso: "formularios",
    icono: "Pencil",
    async preparar(a, u): Promise<Tarjeta> {
      const c = await buscar(a.canal, u);
      const cambios = lineas(["Nombre nuevo", a.nombre], ["Tipo", a.tipo && TIPOS_CANAL[a.tipo].etiqueta], ["WhatsApp", a.whatsapp], ["Mensaje", a.mensaje], ["Queda", a.encendido === undefined ? null : a.encendido ? "Encendido" : "Apagado"]);
      if (!cambios.length) throw new ErrorHerramienta("No quedó claro qué cambiar.");
      return { args: { ...a, canal: c.id }, lineas: [{ etiqueta: "Canal", valor: c.nombre }, ...cambios], ...(a.encendido === false ? { aviso: "Su enlace corto deja de funcionar. Los leads que ya trajo se conservan." } : {}) };
    },
    async hacer(a, u): Promise<Hecho> {
      const c = await buscar(a.canal, u);
      let mensaje: string | undefined;
      if (a.nombre || a.tipo || a.whatsapp || a.mensaje) mensaje = (await exigir(guardarCanal(formData({ id: c.id, nombre: a.nombre ?? c.nombre, tipo: a.tipo ?? c.tipo, whatsapp: a.whatsapp ?? c.whatsapp, mensaje: a.mensaje ?? c.mensaje, notas: c.notas })))).mensaje;
      if (a.encendido !== undefined) mensaje = (await exigir(encenderCanal(c.id, a.encendido))).mensaje;
      return { mensaje, enlace: VER };
    },
  }),
  definir({
    nombre: "eliminar_canal",
    titulo: "Eliminar un canal",
    descripcion: "Borra un canal propio que no haya traído leads. Los que vienen con Machea solo se apagan (editar_canal).",
    entrada: z.object({ canal }),
    grupo: "canales",
    escribe: true,
    peligro: true,
    permiso: "formularios",
    icono: "Trash2",
    async preparar(a, u): Promise<Tarjeta> {
      const c = await buscar(a.canal, u);
      const n = (await leadsPorCanal(u.empresaId)).get(c.id) ?? 0;
      if (c.clave || n) throw new ErrorHerramienta(n ? `No se puede borrar: ${plural(n, "lead llegó", "leads llegaron")} por ahí. Se puede apagar.` : "Ese canal viene con Machea: se puede apagar, no borrar.");
      return { args: { canal: c.id }, lineas: lineas(["Canal", c.nombre]), aviso: "Se borra para siempre y su enlace deja de funcionar." };
    },
    async hacer(a, u): Promise<Hecho> {
      return { mensaje: (await exigir(borrarCanal((await buscar(a.canal, u)).id))).mensaje, enlace: VER };
    },
  }),
  definir({
    nombre: "anotar_inversion",
    titulo: "Anotar una inversión",
    descripcion: "Anota cuánto se gastó en un canal entre dos fechas, para ver cuánto cuesta cada lead y cada cita.",
    entrada: z.object({ canal, valor: z.number().int().min(1).describe("En pesos."), desde: fecha, hasta: fecha, campana: corto(200).optional() }),
    grupo: "canales",
    escribe: true,
    permiso: "formularios",
    icono: "Wallet",
    async preparar(a, u): Promise<Tarjeta> {
      const c = await buscar(a.canal, u);
      if (a.hasta < a.desde) throw new ErrorHerramienta("La fecha final va después de la inicial.");
      return { args: { ...a, canal: c.id }, lineas: lineas(["Canal", c.nombre], ["Valor", pesos(a.valor)], ["Desde", a.desde], ["Hasta", a.hasta], ["Campaña", a.campana]) };
    },
    async hacer(a, u): Promise<Hecho> {
      const c = await buscar(a.canal, u);
      return { mensaje: (await exigir(guardarGasto(formData({ canalId: c.id, campana: a.campana, desde: a.desde, hasta: a.hasta, valor: a.valor })))).mensaje, enlace: VER };
    },
  }),
  definir({
    nombre: "eliminar_inversion",
    titulo: "Eliminar una inversión",
    descripcion: "Borra una inversión anotada por error.",
    entrada: z.object({ inversion: ficha("La inversión", "G", "ver_canales") }),
    grupo: "canales",
    escribe: true,
    peligro: true,
    permiso: "formularios",
    icono: "Trash2",
    async preparar(a, u): Promise<Tarjeta> {
      const g = (await gastosRecientes(u.empresaId)).find((x) => x.id === a.inversion);
      if (!g) throw new ErrorHerramienta("Esa inversión ya no está.");
      return { lineas: lineas(["Canal", g.canal], ["Valor", pesos(g.valor)], ["Desde", g.desde], ["Hasta", g.hasta], ["Campaña", g.campana]), aviso: "Se borra para siempre." };
    },
    async hacer(a): Promise<Hecho> {
      return { mensaje: (await exigir(borrarGasto(a.inversion))).mensaje, enlace: VER };
    },
  }),
];
