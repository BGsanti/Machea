import { and, asc, desc, eq, getTableColumns, inArray, or, sql } from "drizzle-orm";
import { soloVeLoSuyo } from "@/auth/permisos";
import { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { candidatos, prospectoContactos, prospectoPersonas, prospectos, usuarios } from "@/db/esquema";
import type { Medios } from "./secuencia";

/** Lo que se lee de la prospección. Cada consulta se limita a la empresa y, si quien mira es un asesor, a lo suyo. */

/** Lo suyo son las que tiene asignadas y las que ya contactó: si le contestan cuando la empresa va en otro canal, puede anotarlo. */
export const delUsuario = (u: Usuario) =>
  and(
    eq(prospectos.empresaId, u.empresaId),
    soloVeLoSuyo(u.rol) ? or(eq(prospectos.propietarioId, u.id), sql`exists (select 1 from crm.prospecto_contactos c where c.prospecto_id = ${prospectos.id} and c.usuario_id = ${u.id})`) : undefined,
  );

export interface PersonaVista {
  id: string;
  nombre: string;
  cargo: string | null;
  correo: string | null;
  telefono: string | null;
  linkedin: string | null;
}
export interface LeadDeProspecto {
  id: string;
  estado: string;
  /** Llegó por Camila, la web o lo pasamos nosotros. */
  nombre: string;
}
export interface ProspectoVista {
  id: string;
  nombre: string;
  tipo: string;
  ciudad: string | null;
  sitioWeb: string | null;
  linkedin: string | null;
  telefonos: string[];
  correos: string[];
  prioridad: string;
  puntaje: number | null;
  porque: string | null;
  proyecto: string | null;
  notas: string | null;
  fuente: string | null;
  estado: string;
  paso: number;
  proximoEn: string | null;
  ultimoContactoEn: string | null;
  noContactar: boolean;
  conCamila: boolean;
  propietarioId: string | null;
  visitada: boolean;
  /** Canales por los que ya se le habló. */
  canales: string[];
  conLogo: boolean;
  personas: PersonaVista[];
  lead: LeadDeProspecto | null;
}

/** Un sitio que no respondió hoy puede responder mañana: se vuelve a intentar una vez al día. */
export const tocaBuscarLogo = (buscado: Date | null) => !buscado || Date.now() - buscado.getTime() > 86_400_000;

const digitos = sql<string>`right(regexp_replace(coalesce(${candidatos.telefono}, ''), '\\D', '', 'g'), 10)`;

export async function listarProspectos(u: Usuario): Promise<ProspectoVista[]> {
  const db = await bd();
  const { logo: _logo, ...columnas } = getTableColumns(prospectos);
  const filas = await db
    .select({ ...columnas, hayLogo: sql<boolean>`${prospectos.logo} is not null` })
    .from(prospectos)
    .where(delUsuario(u))
    .orderBy(asc(prospectos.prioridad), sql`${prospectos.puntaje} desc nulls last`, asc(prospectos.nombre))
    .limit(5000);
  if (!filas.length) return [];
  const [personas, canales, leads] = await Promise.all([
    db.select().from(prospectoPersonas).where(eq(prospectoPersonas.empresaId, u.empresaId)).orderBy(asc(prospectoPersonas.creadoEn), asc(prospectoPersonas.nombre)),
    db
      .selectDistinct({ id: prospectoContactos.prospectoId, canal: prospectoContactos.canal })
      .from(prospectoContactos)
      .where(and(eq(prospectoContactos.empresaId, u.empresaId), sql`${prospectoContactos.resultado} <> 'nota'`)),
    db
      .select({ id: candidatos.id, estado: candidatos.estado, nombre: sql<string>`concat_ws(' ', ${candidatos.nombre}, ${candidatos.apellidos})`, tel: digitos, noContactar: candidatos.noContactar })
      .from(candidatos)
      .where(eq(candidatos.empresaId, u.empresaId)),
  ]);
  const porId = new Map<string, PersonaVista[]>();
  for (const { id, prospectoId, nombre, cargo, correo, telefono, linkedin } of personas) porId.set(prospectoId, [...(porId.get(prospectoId) ?? []), { id, nombre, cargo, correo, telefono, linkedin }]);
  const canalesDe = new Map<string, string[]>();
  for (const c of canales) canalesDe.set(c.id, [...(canalesDe.get(c.id) ?? []), c.canal]);
  const leadPorId = new Map(leads.map((l) => [l.id, l]));
  // Camila guarda sus llamadas como leads: se reconocen por el teléfono de la empresa.
  const leadPorTel = new Map(leads.filter((l) => l.tel.length === 10).map((l) => [l.tel, l]));
  return filas.map((f) => {
    const lead = (f.candidatoId ? leadPorId.get(f.candidatoId) : undefined) ?? f.telefonos.map((t) => leadPorTel.get(t)).find(Boolean);
    const usados = canalesDe.get(f.id) ?? [];
    return {
      id: f.id,
      nombre: f.nombre,
      tipo: f.tipo,
      ciudad: f.ciudad,
      sitioWeb: f.sitioWeb,
      linkedin: f.linkedin,
      telefonos: f.telefonos,
      correos: f.correos,
      prioridad: f.prioridad,
      puntaje: f.puntaje,
      porque: f.porque,
      proyecto: f.proyecto,
      notas: f.notas,
      fuente: f.fuente,
      estado: f.estado,
      paso: f.paso,
      proximoEn: f.proximoEn,
      ultimoContactoEn: f.ultimoContactoEn?.toISOString() ?? null,
      noContactar: f.noContactar || Boolean(lead?.noContactar),
      conCamila: Boolean(f.conCamilaEn),
      propietarioId: f.propietarioId,
      visitada: usados.includes("visita"),
      canales: usados,
      // Sin buscar todavía: se intenta. Buscado y sin encontrar: van las iniciales.
      conLogo: Boolean(f.sitioWeb) && (f.hayLogo || tocaBuscarLogo(f.logoBuscadoEn)),
      personas: porId.get(f.id) ?? [],
      lead: lead ? { id: lead.id, estado: lead.estado, nombre: lead.nombre } : null,
    };
  });
}

export interface ContactoVista {
  id: string;
  canal: string;
  resultado: string;
  nota: string | null;
  quien: string | null;
  creadoEn: string;
}

export async function historialDe(u: Usuario, id: string): Promise<ContactoVista[]> {
  const db = await bd();
  const filas = await db
    .select({ id: prospectoContactos.id, canal: prospectoContactos.canal, resultado: prospectoContactos.resultado, nota: prospectoContactos.nota, quien: usuarios.name, creadoEn: prospectoContactos.creadoEn })
    .from(prospectoContactos)
    .innerJoin(prospectos, eq(prospectos.id, prospectoContactos.prospectoId))
    .leftJoin(usuarios, eq(usuarios.id, prospectoContactos.usuarioId))
    .where(and(eq(prospectoContactos.prospectoId, id), delUsuario(u)))
    .orderBy(desc(prospectoContactos.creadoEn))
    .limit(100);
  return filas.map((f) => ({ ...f, creadoEn: f.creadoEn.toISOString() }));
}

/** La base o una transacción. Quien ya está en una transacción pasa la suya: pedir otra conexión ahí adentro se bloquea. */
type Lector = Pick<Awaited<ReturnType<typeof bd>>, "select">;

/** Con qué se puede contactar a cada empresa: lo de la empresa o lo de alguna de sus personas. */
export async function mediosDe(db: Lector, filas: { id: string; telefonos: string[]; correos: string[] }[]): Promise<Map<string, Medios & { linkedin: boolean }>> {
  const personas = filas.length
    ? await db
        .select({ id: prospectoPersonas.prospectoId, correo: prospectoPersonas.correo, telefono: prospectoPersonas.telefono, linkedin: prospectoPersonas.linkedin })
        .from(prospectoPersonas)
        .where(inArray(prospectoPersonas.prospectoId, filas.map((f) => f.id)))
    : [];
  return new Map(
    filas.map((f) => {
      const suyas = personas.filter((p) => p.id === f.id);
      return [f.id, { correo: f.correos.length > 0 || suyas.some((p) => p.correo), llamada: f.telefonos.length > 0 || suyas.some((p) => p.telefono), linkedin: suyas.some((p) => p.linkedin) }];
    }),
  );
}

export interface FilaResultado {
  canal: string;
  quien: string | null;
  contactadas: number;
  respondieron: number;
  demos: number;
}

/** Empresas (no mensajes) contactadas, que respondieron y que agendaron, por canal y por persona. */
export async function resultadosDe(u: Usuario): Promise<FilaResultado[]> {
  const db = await bd();
  const empresas = (filtro: string[]) => sql<number>`(count(distinct ${prospectoContactos.prospectoId}) filter (where ${inArray(prospectoContactos.resultado, filtro)}))::int`;
  return db
    .select({
      canal: prospectoContactos.canal,
      quien: usuarios.name,
      contactadas: sql<number>`count(distinct ${prospectoContactos.prospectoId})::int`,
      respondieron: empresas(["respondio", "demo", "no_interesa", "no_contactar"]),
      demos: empresas(["demo"]),
    })
    .from(prospectoContactos)
    .innerJoin(prospectos, eq(prospectos.id, prospectoContactos.prospectoId))
    .leftJoin(usuarios, eq(usuarios.id, prospectoContactos.usuarioId))
    .where(and(delUsuario(u), sql`${prospectoContactos.resultado} <> 'nota'`))
    .groupBy(prospectoContactos.canal, usuarios.id, usuarios.name)
    .orderBy(asc(prospectoContactos.canal), asc(usuarios.name));
}
