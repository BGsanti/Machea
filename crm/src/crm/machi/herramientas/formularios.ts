import { z } from "zod";
import { bd } from "@/db/cliente";
import { formularios } from "@/db/esquema";
import { listarFormularios, obtenerFormulario, slugUnico } from "../../formularios/datos";
import { PLANTILLAS, plantillaFormulario, type PlantillaId } from "../../formularios/plantillas";
import { cambiarEstadoFormulario, eliminarFormulario, guardarFormulario } from "../../formularios/servidor";
import { claveDeEtiqueta, ESTADOS_FORMULARIO, esquemaConfig, pendientesParaPublicar, type CampoForm, type ConfigFormulario, type EstadoFormulario } from "../../formularios/tipos";
import { obtenerConfiguracion } from "../../servidor/consultas";
import { sinAcentos } from "../../servidor/texto";
import { ConVista, corto, definir, elegir, ErrorHerramienta, exigir, lineas, plural, ref, varios, type Hecho, type HerramientaMachi, type Tarjeta } from "../nucleo";
import { Cosa } from "../privacidad";
import type { Vista } from "../tipos";

const formulario = ref("El formulario", "F");
const preguntas = z.array(z.object({ pregunta: corto(120), opciones: z.array(corto(80)).max(12).optional().describe("Mínimo dos. Sin opciones, la respuesta es libre."), obligatoria: z.boolean().optional() })).max(10);
const autorizacion = {
  correo_empresa: corto(160).optional().describe("El correo de la empresa para la autorización de datos."),
  enlace_politica: corto(300).optional().describe("El enlace a la política de datos de la empresa."),
};
type Preguntas = z.infer<typeof preguntas>;

const abrir = (id: string) => ({ texto: "Abrir el formulario", href: `/formularios/${id}` });
const vista = (nombre: string, config: ConfigFormulario): Vista => ({ tipo: "formulario", nombre, config, catalogo: ["Aquí salen tus proyectos"] });
const buscar = async (pedido: string) => elegir(await listarFormularios(), pedido, "formularios", (x) => new Cosa("F", x.id, x.nombre));

function sumarPreguntas(campos: CampoForm[], nuevas: Preguntas | undefined): CampoForm[] {
  const r = [...campos];
  for (const x of nuevas ?? []) {
    const conOpciones = (x.opciones?.length ?? 0) >= 2;
    r.push({ id: claveDeEtiqueta(x.pregunta, r.map((c) => c.id)), tipo: conOpciones ? "lista" : "texto", etiqueta: x.pregunta, requerido: x.obligatoria ?? false, ...(conOpciones ? { opciones: x.opciones } : {}) });
  }
  return r;
}
/** Llena lo que la plantilla deja entre corchetes en la autorización de datos. */
function autorizar(texto: string, a: { correo_empresa?: string; enlace_politica?: string }): string {
  const t = a.correo_empresa ? texto.replace("[correo de la empresa]", a.correo_empresa) : texto;
  return a.enlace_politica ? t.replace("[enlace a la política de la empresa]", a.enlace_politica) : t;
}
function revisar(config: unknown): ConfigFormulario {
  const r = esquemaConfig.safeParse(config);
  if (!r.success) throw new ErrorHerramienta(r.error.issues[0]?.message ?? "Revisa las preguntas del formulario.");
  return r.data;
}
const lineasPreguntas = (nuevas: Preguntas | undefined): [string, string][] => (nuevas ?? []).map((x) => ["Pregunta", x.opciones?.length ? `${x.pregunta} (${x.opciones.join(", ")})` : x.pregunta]);
const FALTA = "Para publicarlo falta el correo de la empresa y el enlace a su política de datos, que van en la autorización. ";

interface Nuevo {
  plantilla: PlantillaId;
  nombre?: string;
  titulo?: string;
  preguntas_extra?: Preguntas;
  correo_empresa?: string;
  enlace_politica?: string;
}
async function armar(a: Nuevo) {
  const { nombreEmpresa } = await obtenerConfiguracion();
  const p = plantillaFormulario(a.plantilla, nombreEmpresa);
  const c = p.config;
  return {
    nombre: a.nombre ?? p.nombre,
    config: revisar({ ...c, campos: sumarPreguntas(c.campos, a.preguntas_extra), textos: { ...c.textos, ...(a.titulo ? { titulo: a.titulo } : {}) }, consentimiento: { ...c.consentimiento, texto: autorizar(c.consentimiento.texto, a) } }),
  };
}

const esquemaEditar = z.object({
  formulario,
  nombre: corto(120).optional().describe("Cómo se llama dentro del CRM."),
  titulo: corto(120).optional(),
  subtitulo: corto(240).optional(),
  boton: corto(40).optional().describe("El texto del botón."),
  mensaje_final: corto(400).optional().describe("Lo que lee quien ya lo envió."),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Usa un color como #ff6259.").optional(),
  agregar_preguntas: preguntas.optional(),
  quitar_preguntas: z.array(corto(120)).max(20).optional().describe("El texto de cada pregunta que se quita."),
  ...autorizacion,
});

async function editado(a: z.infer<typeof esquemaEditar>) {
  const f = await obtenerFormulario((await buscar(a.formulario)).id);
  if (!f?.config) throw new ErrorHerramienta("Ese formulario no se puede abrir.");
  const c = f.config;
  const quitar = (a.quitar_preguntas ?? []).map((q) => {
    const t = sinAcentos(q);
    const x = c.campos.find((k) => sinAcentos(k.etiqueta) === t) ?? c.campos.find((k) => sinAcentos(k.etiqueta).includes(t));
    if (!x) throw new ErrorHerramienta(`No tiene la pregunta «${q}». Tiene: ${c.campos.map((k) => k.etiqueta).join(", ")}.`);
    return x;
  });
  const config = revisar({
    ...c,
    campos: sumarPreguntas(c.campos.filter((k) => !quitar.includes(k)), a.agregar_preguntas),
    marca: { ...c.marca, ...(a.color ? { color: a.color } : {}) },
    textos: { ...c.textos, ...(a.titulo ? { titulo: a.titulo } : {}), ...(a.subtitulo ? { subtitulo: a.subtitulo } : {}), ...(a.boton ? { boton: a.boton } : {}), ...(a.mensaje_final ? { exitoMensaje: a.mensaje_final } : {}) },
    consentimiento: { ...c.consentimiento, texto: autorizar(c.consentimiento.texto, a) },
  });
  return { f, config, quitar, nombre: a.nombre ?? f.nombre };
}

export const FORMULARIOS: HerramientaMachi[] = [
  definir({
    nombre: "ver_formularios",
    titulo: "Ver los formularios",
    descripcion: "Los formularios de la empresa, su estado y cuántas respuestas llevan. Con `formulario`, también sus preguntas y textos.",
    entrada: z.object({ formulario: formulario.optional() }),
    grupo: "formularios",
    permiso: "formularios",
    async hacer(a) {
      if (!a.formulario) return { formularios: (await listarFormularios()).map((f) => ({ formulario: new Cosa("F", f.id, f.nombre), se_llama: f.nombre, estado: f.estado, respuestas: f.envios })) };
      const x = await buscar(a.formulario);
      const f = await obtenerFormulario(x.id);
      if (!f?.config) throw new ErrorHerramienta("Ese formulario no se puede abrir.");
      return new ConVista(
        { formulario: new Cosa("F", f.id, f.nombre), se_llama: f.nombre, estado: f.estado, respuestas: x.envios, titulo: f.config.textos.titulo, subtitulo: f.config.textos.subtitulo, boton: f.config.textos.boton, preguntas: f.config.campos.map((c) => ({ pregunta: c.etiqueta, opciones: c.opciones, obligatoria: c.requerido })), falta_para_publicar: pendientesParaPublicar(f.config) },
        vista(f.nombre, f.config),
      );
    },
  }),
  definir({
    nombre: "crear_formulario",
    titulo: "Crear un formulario",
    descripcion: "Crea un formulario desde una plantilla: comprador (compra o arriendo), proyecto (vivienda nueva, subsidio), demo (empresas) o apartamento (la página de un solo proyecto). Ya trae nombre, celular, correo y la autorización de datos. Queda en borrador, salvo que pidan publicarlo.",
    entrada: z.object({
      plantilla: z.enum(Object.keys(PLANTILLAS) as [PlantillaId, ...PlantillaId[]]),
      nombre: corto(120).optional().describe("Cómo se llama dentro del CRM."),
      titulo: corto(120).optional().describe("El título que ve quien lo llena."),
      preguntas_extra: preguntas.optional(),
      publicar: z.literal(true).optional().describe("Solo si pidieron publicarlo de una vez."),
      ...autorizacion,
    }),
    grupo: "formularios",
    escribe: true,
    permiso: "formularios",
    icono: "ClipboardList",
    async preparar(a): Promise<Tarjeta> {
      const { nombre, config } = await armar(a);
      const falta = pendientesParaPublicar(config).length > 0;
      return {
        lineas: lineas(["Plantilla", PLANTILLAS[a.plantilla].etiqueta], ["Nombre", nombre], ["Título", a.titulo], ...lineasPreguntas(a.preguntas_extra), ["Preguntas", `${config.campos.length} en total`]),
        aviso: a.publicar && !falta ? "Queda publicado: cualquiera con el enlace lo puede llenar." : `${falta && a.publicar ? FALTA : ""}Queda en borrador: nadie lo ve hasta que lo publiques.`,
        vista: vista(nombre, config),
      };
    },
    async hacer(a, u): Promise<Hecho> {
      const { nombre, config } = await armar(a);
      const db = await bd();
      const [f] = await db
        .insert(formularios)
        .values({ empresaId: u.empresaId, nombre, slug: await slugUnico(nombre), estado: "borrador", config, propietarioId: u.id, creadoPorId: u.id })
        .returning({ id: formularios.id });
      const publicado = a.publicar && !pendientesParaPublicar(config).length ? (await cambiarEstadoFormulario(f!.id, "activo")).ok : false;
      return { mensaje: publicado ? "Listo, quedó publicado." : "Listo, quedó en borrador.", nuevo: new Cosa("F", f!.id, nombre), enlace: abrir(f!.id) };
    },
  }),
  definir({
    nombre: "editar_formulario",
    titulo: "Editar un formulario",
    descripcion: "Cambia los textos, el color o las preguntas de un formulario que ya existe. Lo que no se diga queda igual.",
    entrada: esquemaEditar,
    grupo: "formularios",
    escribe: true,
    permiso: "formularios",
    icono: "Pencil",
    async preparar(a): Promise<Tarjeta> {
      const { f, config, quitar, nombre } = await editado(a);
      const cambios = lineas(["Nombre nuevo", a.nombre], ["Título", a.titulo], ["Subtítulo", a.subtitulo], ["Botón", a.boton], ["Mensaje final", a.mensaje_final], ["Color", a.color], ...lineasPreguntas(a.agregar_preguntas), ["Se quitan", quitar.length ? varios(quitar.map((x) => x.etiqueta)) : null], ["Correo", a.correo_empresa], ["Política", a.enlace_politica]);
      if (!cambios.length) throw new ErrorHerramienta("No quedó claro qué cambiar. Pregúntaselo a la persona.");
      return { args: { ...a, formulario: f.id }, lineas: [{ etiqueta: "Formulario", valor: f.nombre }, ...cambios], ...(f.estado === "activo" ? { aviso: "Está publicado: el cambio se ve de inmediato." } : {}), vista: vista(nombre, config) };
    },
    async hacer(a): Promise<Hecho> {
      const { f, config, nombre } = await editado(a);
      return { mensaje: (await exigir(guardarFormulario(f.id, nombre, config))).mensaje, nuevo: new Cosa("F", f.id, nombre), enlace: abrir(f.id) };
    },
  }),
  definir({
    nombre: "estado_formulario",
    titulo: "Publicar o pausar un formulario",
    descripcion: "Publica un formulario (activo), lo pausa o lo devuelve a borrador.",
    entrada: z.object({ formulario, estado: z.enum(["activo", "pausado", "borrador"]) }),
    grupo: "formularios",
    escribe: true,
    permiso: "formularios",
    icono: "Rocket",
    async preparar(a): Promise<Tarjeta> {
      const x = await buscar(a.formulario);
      const f = await obtenerFormulario(x.id);
      if (!f?.config) throw new ErrorHerramienta("Ese formulario no se puede abrir.");
      if (f.estado === a.estado) throw new ErrorHerramienta(`Ese formulario ya está en «${ESTADOS_FORMULARIO[a.estado]}».`);
      if (a.estado === "activo" && pendientesParaPublicar(f.config).length) throw new ErrorHerramienta(`${FALTA}Pídeselos a la persona y ponlos con editar_formulario.`);
      return {
        args: { formulario: x.id, estado: a.estado },
        titulo: { activo: "Publicar un formulario", pausado: "Pausar un formulario", borrador: "Volver a borrador" }[a.estado],
        lineas: lineas(["Formulario", f.nombre], ["Hoy está", ESTADOS_FORMULARIO[f.estado as EstadoFormulario]], ["Queda", ESTADOS_FORMULARIO[a.estado]]),
        aviso: a.estado === "activo" ? "Cualquiera con el enlace lo va a poder llenar." : "Deja de recibir respuestas. Las que ya llegaron se conservan.",
        vista: vista(f.nombre, f.config),
      };
    },
    async hacer(a): Promise<Hecho> {
      const x = await buscar(a.formulario);
      return { mensaje: (await exigir(cambiarEstadoFormulario(x.id, a.estado))).mensaje, enlace: abrir(x.id) };
    },
  }),
  definir({
    nombre: "eliminar_formulario",
    titulo: "Eliminar un formulario",
    descripcion: "Borra un formulario para siempre. Los leads que llegaron por él se conservan. Si solo no debe recibir más respuestas, mejor pausarlo.",
    entrada: z.object({ formulario }),
    grupo: "formularios",
    escribe: true,
    peligro: true,
    permiso: "formularios",
    icono: "Trash2",
    async preparar(a): Promise<Tarjeta> {
      const x = await buscar(a.formulario);
      return { args: { formulario: x.id }, lineas: lineas(["Formulario", x.nombre], ["Ha recibido", plural(x.envios, "respuesta", "respuestas")]), aviso: "Se borra para siempre y su enlace deja de funcionar. Los leads que llegaron por él se quedan." };
    },
    async hacer(a): Promise<Hecho> {
      return { mensaje: (await exigir(eliminarFormulario((await buscar(a.formulario)).id))).mensaje, enlace: { texto: "Ver los formularios", href: "/formularios" } };
    },
  }),
];
