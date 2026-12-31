"use server";

import { revalidatePath } from "next/cache";
import { requerirPermiso } from "@/auth/sesion";
import type { EstadoAccion } from "../servidor/acciones";
import { textoDeError } from "../servidor/errores";
import { cambiarActivo, cambiarIncluirRegistrados, guardarConexion, probarConexion, quitarConexion } from "./conexion";
import { conectarElegido, olvidarPermiso } from "./cuentas";
import { olvidarSinConexion, reactivarFallidos, reintentarPendientes } from "./eventos";
import { borrarRegla, cambiarRegla, crearRegla, reglasDe, validarValor, type Resultado } from "./reglas";
import { calidadSegunMeta, type CalidadEvento } from "./salud";

/** Las acciones de la pantalla Meta (/canales/meta). Solo el dueño de la cuenta (permiso «configurar»). */

const texto = (d: FormData, k: string) => (typeof d.get(k) === "string" ? (d.get(k) as string) : "");
type Quien = Awaited<ReturnType<typeof requerirPermiso>>;

async function correr(fn: (u: Quien) => Promise<EstadoAccion>): Promise<EstadoAccion> {
  try {
    const u = await requerirPermiso("configurar");
    const r = await fn(u);
    olvidarSinConexion(u.empresaId);
    revalidatePath("/canales", "layout");
    revalidatePath("/configuracion");
    return r;
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}
const contar = (r: Resultado, mensaje: string): EstadoAccion => (r.ok ? { ok: true, mensaje } : { ok: false, mensaje: r.error });
const confirmado = (d: FormData, u: Quien) => (texto(d, "confirma") === "on" ? { usuarioId: u.id, nombre: u.nombre } : null);

export async function guardarMeta(datos: FormData): Promise<EstadoAccion> {
  return correr(async (u) => {
    const r = await guardarConexion(u.empresaId, { pixelId: texto(datos, "pixelId"), token: texto(datos, "token"), codigoPrueba: texto(datos, "codigoPrueba"), confirma: confirmado(datos, u) });
    if (r.ok) await reactivarFallidos(u.empresaId);
    return contar(r, "Píxel conectado. Ahora pulsa «Probar».");
  });
}

/** `pixel`: «cuenta|píxel», o «cuenta|» para crear uno nuevo en esa cuenta. */
export async function elegirPixel(datos: FormData): Promise<EstadoAccion> {
  return correr(async (u) => {
    const [cuentaId = "", pixelId = ""] = texto(datos, "pixel").split("|");
    const r = await conectarElegido(u.empresaId, { cuentaId, pixelId: pixelId || null, nombre: texto(datos, "nombre").trim() || "Píxel de mi empresa", confirma: confirmado(datos, u) });
    if (r.ok) await reactivarFallidos(u.empresaId);
    return contar(r, pixelId ? "Píxel conectado." : "Píxel creado y conectado.");
  });
}
export async function cancelarEleccion(): Promise<EstadoAccion> {
  return correr(async (u) => (await olvidarPermiso(u.empresaId), { ok: true, mensaje: "Listo, no se conectó nada." }));
}

export async function probarMeta(evento = "Lead"): Promise<EstadoAccion> {
  return correr(async (u) => {
    if (!(await reglasDe(u.empresaId)).some((r) => r.evento === evento)) return { ok: false, mensaje: "Ese evento ya no existe." };
    const r = await probarConexion(u.empresaId, evento);
    return contar(r, r.ok ? r.mensaje : "");
  });
}

export async function encenderMeta(activo: boolean): Promise<EstadoAccion> {
  return correr(async (u) => {
    await cambiarActivo(u.empresaId, activo);
    return { ok: true, mensaje: activo ? "Conexión encendida." : "Conexión apagada: no se enviará nada a Meta." };
  });
}

export async function incluirRegistrados(incluir: boolean): Promise<EstadoAccion> {
  return correr(async (u) => {
    await cambiarIncluirRegistrados(u.empresaId, incluir);
    return { ok: true, mensaje: incluir ? "También irán los leads que registra tu equipo." : "Solo irán los leads que llenaron un formulario." };
  });
}

export async function quitarMeta(): Promise<EstadoAccion> {
  return correr(async (u) => (await quitarConexion(u.empresaId), { ok: true, mensaje: "Se quitó la conexión y se borró el token." }));
}

export async function crearEvento(datos: FormData): Promise<EstadoAccion> {
  return correr(async (u) =>
    contar(
      await crearRegla(u.empresaId, { evento: texto(datos, "evento"), disparador: texto(datos, "disparador"), condicion: texto(datos, "condicion"), valorTipo: texto(datos, "valorTipo"), valorFijo: texto(datos, "valorFijo") }),
      "Evento creado. Desde ahora se manda solo.",
    ),
  );
}

export async function encenderEvento(id: string, activa: boolean): Promise<EstadoAccion> {
  return correr(async (u) => contar(await cambiarRegla(u.empresaId, id, { activa }), activa ? "Evento encendido." : "Evento apagado: ya no se manda."));
}

export async function ponerValor(id: string, datos: FormData): Promise<EstadoAccion> {
  return correr(async (u) => {
    const regla = (await reglasDe(u.empresaId)).find((r) => r.id === id);
    if (!regla) return { ok: false, mensaje: "Ese evento ya no existe." };
    const v = validarValor(texto(datos, "valorTipo"), texto(datos, "valorFijo"), regla.disparador);
    if (!v.ok) return { ok: false, mensaje: v.error };
    return contar(await cambiarRegla(u.empresaId, id, { valorTipo: v.valorTipo, valorFijo: v.valorFijo }), "Valor guardado.");
  });
}

export async function borrarEvento(id: string): Promise<EstadoAccion> {
  return correr(async (u) => (await borrarRegla(u.empresaId, id), { ok: true, mensaje: "Evento borrado." }));
}

/** Los fallidos de los últimos 7 días vuelven a la cola y se mandan de una vez. */
export async function reintentarAhora(): Promise<EstadoAccion> {
  return correr(async (u) => {
    await reactivarFallidos(u.empresaId);
    const r = await reintentarPendientes({ empresaId: u.empresaId });
    if (!r.enviados && !r.fallidos) return { ok: true, mensaje: "No había nada por reintentar." };
    return { ok: !r.fallidos, mensaje: `${r.enviados} recibidos por Meta${r.fallidos ? `, ${r.fallidos} volvieron a fallar` : ""}.` };
  });
}

export async function verCalidad(): Promise<{ ok: true; eventos: CalidadEvento[] } | { ok: false; error: string }> {
  try {
    return await calidadSegunMeta((await requerirPermiso("configurar")).empresaId);
  } catch (e) {
    return { ok: false, error: textoDeError(e) };
  }
}
