"use server";

import { revalidatePath } from "next/cache";
import { requerirUsuario } from "@/auth/sesion";
import { ejecutarPropuesta, type Confirmada } from "./confirmar";
import { puede } from "@/auth/permisos";
import { listarCanales } from "../canales/datos";
import { listarFormularios } from "../formularios/datos";
import { personasAsignables } from "../servidor/equipo-consultas";
import { listarProspectos } from "../prospeccion/datos";
import { obtenerConfiguracion } from "../servidor/consultas";
import { buscarParaCampo } from "../servidor/repositorio";
import { sinAcentos } from "../servidor/texto";
import { esAtajo, responderAtajo } from "./atajos";
import { bovedaVacia, esquemaBoveda, type Respuesta } from "./tipos";
import { textoDeError } from "../servidor/errores";

/** Un botón de Machi: respuesta directa del CRM, sin IA. */
export async function pedirAtajo(id: unknown, boveda: unknown): Promise<{ ok: true; respuesta: Respuesta } | { ok: false; mensaje: string }> {
  const u = await requerirUsuario();
  if (!esAtajo(id)) return { ok: false, mensaje: "Ese botón ya no existe." };
  try {
    return { ok: true, respuesta: await responderAtajo(id, u, esquemaBoveda.safeParse(boveda).data ?? bovedaVacia()) };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

/** La persona tocó «Confirmar». */
export async function confirmarPropuesta(propuesta: unknown): Promise<Confirmada> {
  const u = await requerirUsuario();
  const r = await ejecutarPropuesta(propuesta, u);
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

export interface Mencion {
  letra: "L" | "P" | "F" | "K" | "X";
  id: string;
  nombre: string;
}

/** Lo que se puede nombrar con «@» en la caja de Machi: solo lo que esta persona ya puede ver. */
export async function buscarMenciones(q: unknown): Promise<Mencion[]> {
  const u = await requerirUsuario();
  const t = typeof q === "string" ? q.trim().slice(0, 60) : "";
  const [leads, gente, formularios, canales, empresas] = await Promise.all([
    buscarParaCampo("candidatos", t, t ? 20 : 5),
    personasAsignables(),
    puede(u.rol, "formularios") ? listarFormularios() : [],
    puede(u.rol, "formularios") ? listarCanales(u.empresaId) : [],
    t.length >= 2 && (await obtenerConfiguracion()).perfil === "machea" ? listarProspectos(u) : [],
  ]);
  const b = sinAcentos(t);
  const de = (letra: Mencion["letra"], l: { id: string; nombre: string }[], max: number): Mencion[] => l.filter((x) => sinAcentos(x.nombre).includes(b)).slice(0, max).map((x) => ({ letra, id: x.id, nombre: x.nombre }));
  // Primero los que empiezan por lo que se escribió.
  const empieza = (x: { nombre: string }) => (sinAcentos(x.nombre).startsWith(b) ? 0 : 1);
  return [...leads.sort((x, y) => empieza(x) - empieza(y)).slice(0, 5).map((x): Mencion => ({ letra: "L", id: x.id, nombre: x.nombre })), ...de("P", gente, 3), ...de("F", formularios, 3), ...de("K", canales, 2), ...de("X", empresas, 4)].slice(0, 10);
}
