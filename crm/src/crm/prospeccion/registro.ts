import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { puede } from "@/auth/permisos";
import type { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { candidatos, eventos, prospectoContactos, prospectoPersonas, prospectos } from "@/db/esquema";
import { fechaLocal } from "../fechas";
import { crear } from "../servidor/repositorio";
import { delUsuario, mediosDe } from "./datos";
import { encolar, reincluir, responsablesDe, sacarDeLaCola } from "./camila";
import { avanzar, CAMILA, PASOS, tieneClave, type Canal, type Estado, type Resultado } from "./secuencia";

/** Anotar un contacto, deshacerlo y convertir la empresa en lead. Los permisos se revisan antes, en acciones.ts. */

type Bd = Awaited<ReturnType<typeof bd>>;
type Respuesta = { ok: boolean; mensaje: string; id?: string };
const no = (mensaje: string): Respuesta => ({ ok: false, mensaje });

export async function anotarContacto(db: Bd, u: Usuario, id: string, { canal, resultado, nota }: { canal: Canal; resultado: Resultado; nota: string | null }): Promise<Respuesta> {
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(prospectos).where(and(eq(prospectos.id, id), delUsuario(u))).for("update");
    if (!p) return no("Esta empresa ya no está en tu lista.");
    if (p.noContactar && resultado !== "nota") return no("Pidieron que no los contacten.");
    const medios = (await mediosDe(tx, [p])).get(p.id)!;
    let s = avanzar({ estado: p.estado as Estado, paso: p.paso, proximoEn: p.proximoEn, noContactar: p.noContactar }, canal, resultado, medios, fechaLocal());
    let propietarioId = p.propietarioId ?? u.id;
    let conCamilaEn = p.conCamilaEn;
    if (resultado !== "nota") {
      const quien = await responsablesDe(tx, u.empresaId);
      if (s.estado === "en_secuencia") {
        const sigue = PASOS[s.paso]!.canal;
        if (sigue === "llamada" && (quien.llamada === CAMILA || conCamilaEn)) {
          const cola = await encolar(tx, u.empresaId, p, s.proximoEn!);
          conCamilaEn = cola === "en_cola" || cola === "llamando" ? (conCamilaEn ?? new Date()) : null;
          if (cola === "excluido") s = { ...s, estado: "no_interesa", proximoEn: null, noContactar: true };
          else if (cola === "agotado" || cola === "ya_hablo") s = { ...s, estado: "sin_respuesta", paso: PASOS.length, proximoEn: null };
        } else propietarioId = quien[sigue] ?? propietarioId;
      } else {
        // Respondió, agendó o se cerró: Camila ya no la llama. Quien lleva ese canal sigue la conversación.
        if (conCamilaEn && !s.noContactar) await sacarDeLaCola(tx, u.empresaId, p.telefonos);
        conCamilaEn = null;
        const suyo = tieneClave(quien, canal) ? quien[canal] : undefined;
        if (suyo && suyo !== CAMILA) propietarioId = suyo;
      }
    }
    // «No contactar» vale para todo: bloquea sus leads y ningún agente vuelve a llamar ni a escribir a esos teléfonos.
    const bloquear = s.noContactar && !p.noContactar;
    const leads = bloquear ? await bloquearLeads(tx, u.empresaId, p) : [];
    const excluidos = bloquear ? await sacarDeLaCola(tx, u.empresaId, await telefonosDeTodos(tx, p), true) : [];
    const antes = { leads, excluidos, propietarioId: p.propietarioId, conCamila: Boolean(p.conCamilaEn), estado: p.estado, paso: p.paso, proximoEn: p.proximoEn, noContactar: p.noContactar, ultimoContactoEn: p.ultimoContactoEn?.toISOString() ?? null };
    const ahora = new Date();
    await tx
      .update(prospectos)
      .set({ ...s, ...(resultado === "nota" ? {} : { ultimoContactoEn: ahora, propietarioId, conCamilaEn }), actualizadoEn: ahora })
      .where(eq(prospectos.id, p.id));
    await tx.insert(prospectoContactos).values({ empresaId: u.empresaId, prospectoId: p.id, usuarioId: u.id, canal, resultado, nota, antes });
    return { ok: true, mensaje: resultado === "nota" ? "Nota guardada." : s.noContactar ? "Anotado. Nadie más la va a contactar." : "Anotado.", id: p.id };
  });
}

async function telefonosDeTodos(tx: Pick<Bd, "select">, p: { id: string; telefonos: string[] }): Promise<string[]> {
  const personas = await tx.select({ telefono: prospectoPersonas.telefono }).from(prospectoPersonas).where(eq(prospectoPersonas.prospectoId, p.id));
  return [...p.telefonos, ...personas.flatMap((x) => x.telefono ?? [])];
}

/** Bloquea los leads de esta empresa (el vinculado y los que tengan alguno de sus teléfonos) y dice cuáles cambió, para poder deshacerlo. */
export async function bloquearLeads(tx: Pick<Bd, "select" | "update">, empresaId: string, p: { id: string; telefonos: string[]; candidatoId: string | null }): Promise<string[]> {
  const telefonos = await telefonosDeTodos(tx, p);
  const suyo = or(p.candidatoId ? eq(candidatos.id, p.candidatoId) : undefined, telefonos.length ? inArray(sql`right(regexp_replace(coalesce(${candidatos.telefono}, ''), '\\D', '', 'g'), 10)`, telefonos) : undefined);
  if (!suyo) return [];
  const r = await tx.update(candidatos).set({ noContactar: true }).where(and(eq(candidatos.empresaId, empresaId), eq(candidatos.noContactar, false), suyo)).returning({ id: candidatos.id });
  return r.map((x) => x.id);
}

/** La demo deja la empresa como lead (para calificarla como a cualquiera) y la cita en la Agenda. */
export async function pasarALead(
  db: Bd,
  u: Usuario,
  id: string,
  inicio: Date,
  nota: string | null,
  { minutos = 25, tipo = "Demo", lugar = null, atiendeId }: { minutos?: number; tipo?: string; lugar?: string | null; atiendeId?: string } = {},
): Promise<{ eventoId: string; leadId: string; nombre: string; telefono: string | null; asunto: string } | undefined> {
  const [p] = await db.select().from(prospectos).where(and(eq(prospectos.id, id), eq(prospectos.empresaId, u.empresaId)));
  if (!p) return;
  const [persona] = await db.select().from(prospectoPersonas).where(eq(prospectoPersonas.prospectoId, id)).orderBy(prospectoPersonas.creadoEn).limit(1);
  const duenoId = p.propietarioId ?? u.id;
  let leadId = p.candidatoId;
  if (!leadId) {
    const partes = persona?.nombre.split(/\s+/) ?? [];
    leadId = await crear(
      "candidatos",
      {
        nombre: partes.length > 1 ? partes[0] : null,
        apellidos: partes.length > 1 ? partes.slice(1).join(" ") : (partes[0] ?? "(sin contacto)"),
        compania: p.nombre,
        cargo: persona?.cargo ?? null,
        telefono: persona?.telefono ?? p.telefonos[0] ?? null,
        email: persona?.correo ?? p.correos[0] ?? null,
        sitioWeb: p.sitioWeb,
        ciudad: p.ciudad,
        estado: "contactado",
        descripcion: ["Viene de Prospección.", p.porque, p.notas].filter(Boolean).join("\n"),
        propietarioId: duenoId,
      },
      u.id,
    );
    await db.update(prospectos).set({ candidatoId: leadId }).where(eq(prospectos.id, id));
  }
  const asunto = tipo === "Demo" ? `Demo de Machea · ${p.nombre}` : `${tipo} · ${p.nombre}`;
  const [cita] = await db
    .insert(eventos)
    .values({
      empresaId: u.empresaId,
      propietarioId: atiendeId ?? duenoId,
      creadoPorId: u.id,
      asunto,
      descripcion: nota,
      inicio,
      fin: new Date(inicio.getTime() + minutos * 60_000),
      ubicacion: lugar,
      quienObjeto: "candidatos",
      quienId: leadId,
    })
    .returning({ id: eventos.id });
  return { eventoId: cita!.id, leadId, nombre: persona?.nombre ?? p.nombre, telefono: persona?.telefono ?? p.telefonos[0] ?? null, asunto };
}

/** Deshace el último contacto anotado de una empresa (no borra el lead ni la cita que ya se crearon). */
export async function deshacerUltimo(db: Bd, u: Usuario, id: string): Promise<Respuesta> {
  const [p] = await db.select().from(prospectos).where(and(eq(prospectos.id, id), delUsuario(u)));
  if (!p) return no("Esta empresa ya no está en tu lista.");
  const [c] = await db.select().from(prospectoContactos).where(eq(prospectoContactos.prospectoId, id)).orderBy(desc(prospectoContactos.creadoEn)).limit(1);
  if (!c?.antes) return no("No hay nada para deshacer.");
  if (c.usuarioId !== u.id && !puede(u.rol, "repartir")) return no("Solo quien lo anotó puede deshacerlo.");
  const { leads = [], excluidos = [], conCamila = false, propietarioId = p.propietarioId, ...a } = c.antes as { leads?: string[]; excluidos?: string[]; conCamila?: boolean; propietarioId?: string | null; estado: string; paso: number; proximoEn: string | null; noContactar: boolean; ultimoContactoEn: string | null };
  await db.transaction(async (tx) => {
    await reincluir(tx, u.empresaId, excluidos);
    if (c.resultado !== "nota") {
      await tx.update(prospectos).set({ ...a, propietarioId, conCamilaEn: null, ultimoContactoEn: a.ultimoContactoEn ? new Date(a.ultimoContactoEn) : null, actualizadoEn: new Date() }).where(eq(prospectos.id, id));
      // La cola de Camila vuelve a como estaba (después de guardar: la base revisa que la empresa no esté bloqueada).
      if (conCamila && a.proximoEn) {
        const cola = await encolar(tx, u.empresaId, p, a.proximoEn);
        if (cola === "en_cola" || cola === "llamando") await tx.update(prospectos).set({ conCamilaEn: new Date() }).where(eq(prospectos.id, id));
      } else if (p.conCamilaEn) await sacarDeLaCola(tx, u.empresaId, p.telefonos);
    }
    if (leads.length) await tx.update(candidatos).set({ noContactar: false }).where(and(inArray(candidatos.id, leads), eq(candidatos.empresaId, u.empresaId)));
    await tx.delete(prospectoContactos).where(eq(prospectoContactos.id, c.id));
  });
  return { ok: true, mensaje: "Deshecho." };
}
