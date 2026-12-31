import { count, eq } from "drizzle-orm";
import { puede } from "@/auth/permisos";
import { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { candidatos, formularios, proyectos, usuarios } from "@/db/esquema";
import { DEFINICION, type PasoAlta } from "../alta/pasos";
import { marcaDeLaEmpresa } from "../catalogo/datos";
import { altaDe } from "../servidor/alta-bd";
import { obtenerConfiguracion } from "../servidor/consultas";
import type { Vista } from "./tipos";

type Pasos = Extract<Vista, { tipo: "pasos" }>;

/** «¿Por dónde empiezo?» con lo que de verdad le falta a esta empresa, y solo lo que esta persona puede hacer. */
export async function primerosPasos(u: Usuario): Promise<Pasos> {
  const db = await bd();
  const suyos = (t: typeof candidatos | typeof proyectos | typeof usuarios) => db.select({ n: count() }).from(t).where(eq(t.empresaId, u.empresaId)).then((r) => r[0]?.n ?? 0);
  const [{ perfil }, leads, conProyectos, gente, forms, marca, alta] = await Promise.all([
    obtenerConfiguracion(),
    suyos(candidatos),
    suyos(proyectos),
    suyos(usuarios),
    db.select({ estado: formularios.estado }).from(formularios).where(eq(formularios.empresaId, u.empresaId)),
    marcaDeLaEmpresa(),
    altaDe(u.empresaId),
  ]);
  const pasos: (Pasos["pasos"][number] | false)[] = [
    puede(u.rol, "formularios") && { titulo: "Pon tu logo y tus colores", texto: "Así tus formularios se ven como tu empresa. Si tienes página web, los saco de ahí.", hecho: Boolean(marca.colores), pantalla: "marca" },
    perfil === "constructora" && puede(u.rol, "catalogo") && { titulo: "Cuéntame qué proyectos vendes", texto: "Con el nombre basta para empezar. Después agregas precios y fotos.", hecho: conProyectos > 0, pantalla: "nuevo_proyecto" },
    puede(u.rol, "formularios") && { titulo: "Publica tu formulario", texto: "Es la página donde la gente deja sus datos. Cada persona que lo llena te llega aquí como un lead.", hecho: forms.some((f) => f.estado === "activo"), ...(forms.length ? { pantalla: "formularios" as const } : { pide: "Créame un formulario para recibir interesados", pantalla: "formularios" as const }) },
    puede(u.rol, "importar") && { titulo: "Trae la gente que ya tienes", texto: "Sube tu lista de Excel. No repite a nadie ni le escribe a nadie.", hecho: leads > 0, pantalla: "importar" },
    puede(u.rol, "equipo") && { titulo: "Invita a tu equipo", texto: "Cada asesor ve solo los leads que le tocan.", hecho: gente > 1, pantalla: "equipo" },
    ...(u.rol === "admin" ? (Object.keys(alta) as PasoAlta[]).map((p) => ({ titulo: DEFINICION[p].titulo, texto: alta[p]?.estado === "cliente" ? (DEFINICION[p].queHacer ?? DEFINICION[p].texto) : `${DEFINICION[p].texto}${alta[p]?.estado === "listo" ? "" : " Esto lo está haciendo Machea."}`, hecho: alta[p]?.estado === "listo", ...(alta[p]?.estado === "cliente" ? { pantalla: "inicio" as const } : {}) })) : []),
    puede(u.rol, "escribir") && { titulo: leads ? "Llama a los que están esperando" : "Llama a tu primer lead", texto: "Te los pongo en fila: llamas, me dices cómo te fue y yo lo anoto.", hecho: false, atajo: "nuevos" },
  ];
  return { tipo: "pasos", titulo: "Por dónde empezar", pasos: pasos.filter((x) => x !== false) };
}

/** Lo que se dice al mostrarlos: solo el que sigue, no la lista entera. */
export function textoDePasos(v: Pasos): string {
  const falta = v.pasos.filter((p) => !p.hecho);
  const listos = v.pasos.length - falta.length;
  return `${listos ? `Ya tienes ${listos} de ${v.pasos.length} pasos listos. ` : "Empecemos por el principio. "}${falta[0] ? `Lo que sigue: **${falta[0].titulo}**. ${falta[0].texto} Toca «Hagámoslo» y lo hacemos juntos.` : ""}`;
}
