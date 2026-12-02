import { enlaceRegistro } from "../apps";
import { nombresDeIds } from "./repositorio";

/** A qué puede pertenecer una cita: a un lead, o a ese lead ya convertido en contacto. */
const OBJETOS_DE_LEAD = ["candidatos", "contactos"] as const;
type ObjetoDeLead = (typeof OBJETOS_DE_LEAD)[number];

export interface LeadDeCita {
  objeto: ObjetoDeLead;
  id: string;
  nombre: string;
  /** La ficha del lead. */
  href: string;
}

export interface CitaConQuien {
  id: string;
  quienObjeto: string | null;
  quienId: string | null;
}

const esObjetoDeLead = (valor: string | null): valor is ObjetoDeLead => OBJETOS_DE_LEAD.some((o) => o === valor);

/**
 * Una cita privada de otra persona sale en el calendario como «Ocupado»: ni su asunto ni de qué lead es se ven. La
 * propia se ve completa, y una privada sin dueño no es de quien mira.
 */
export const citaOculta = (cita: { privado: boolean; propietarioId: string | null }, usuarioId: string): boolean => cita.privado && cita.propietarioId !== usuarioId;

/**
 * De qué lead es cada cita del calendario, por id de cita. Una cita sin lead (una reunión interna), con un lead que
 * ya no existe o con uno de otra empresa simplemente no aparece en el resultado: nunca se inventa un nombre.
 *
 * Los nombres salen de `nombresDeIds`, que ya limita todo a la empresa actual, así que una cita no puede mostrar a
 * alguien de otra empresa aunque su `quienId` lo nombre. A lo sumo son dos consultas, sin importar cuántas citas haya.
 */
export async function leadsDeCitas(citas: CitaConQuien[]): Promise<Map<string, LeadDeCita>> {
  const idsPorObjeto = new Map<ObjetoDeLead, Set<string>>();
  for (const c of citas) {
    if (!c.quienId || !esObjetoDeLead(c.quienObjeto)) continue;
    idsPorObjeto.set(c.quienObjeto, (idsPorObjeto.get(c.quienObjeto) ?? new Set<string>()).add(c.quienId));
  }

  const nombres = new Map(
    await Promise.all(
      [...idsPorObjeto].map(async ([objeto, ids]) => [objeto, await nombresDeIds(objeto, [...ids])] as const),
    ),
  );

  const resultado = new Map<string, LeadDeCita>();
  for (const c of citas) {
    if (!c.quienId || !esObjetoDeLead(c.quienObjeto)) continue;
    const nombre = nombres.get(c.quienObjeto)?.get(c.quienId);
    if (nombre) resultado.set(c.id, { objeto: c.quienObjeto, id: c.quienId, nombre, href: enlaceRegistro(c.quienObjeto, c.quienId) });
  }
  return resultado;
}
