import { randomUUID } from "node:crypto";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { contratos } from "@/db/esquema";
import { avisarAlEquipo } from "../servidor/alta-aviso";
import { enviarCorreo } from "./correo";
import { contratoFirmado, intentosRecientes } from "./datos";
import { codigoCorrecto, firmaValida, huellaCodigo, huellaDocumento, MAX_INTENTOS, MINUTOS_CODIGO, nuevoCodigo } from "./firma";
import { textoContrato, validarDatos, VERSION, type DatosFirmante } from "./texto";

/** Los dos pasos de la firma. Quien llama (acciones.ts) ya comprobó la sesión, el permiso y que el contrato esté disponible. */

export interface ResultadoContrato {
  ok: boolean;
  mensaje?: string;
  errores?: Partial<Record<keyof DatosFirmante, string>>;
  id?: string;
}
export interface EntradaFirma {
  datos: DatosFirmante;
  firma: string;
  version: string;
  acepta: boolean;
}

const POR_HORA = 5;
const ESPERA_MS = 60_000;
const YA_FIRMADO: ResultadoContrato = { ok: false, mensaje: "Tu empresa ya firmó este contrato." };

/** Paso 1: guarda lo que se va a firmar y manda el código al correo de la cuenta. El texto lo arma el servidor, no el navegador. */
export async function iniciarFirma(usuario: Usuario, entrada: EntradaFirma, ahora = new Date(), enviar = enviarCorreo): Promise<ResultadoContrato> {
  if (entrada?.acepta !== true) return { ok: false, mensaje: "Confirma que leíste el contrato y que puedes firmar por la empresa." };
  if (entrada.version !== VERSION) return { ok: false, mensaje: "El contrato cambió mientras lo leías. Recarga la página para ver el nuevo." };
  const v = validarDatos(entrada.datos ?? {});
  if (!v.ok) return { ok: false, mensaje: "Revisa los datos marcados.", errores: v.errores };
  if (!firmaValida(entrada.firma)) return { ok: false, mensaje: "Dibuja tu firma en el recuadro." };
  if ((await contratoFirmado())?.version === VERSION) return YA_FIRMADO;

  const recientes = await intentosRecientes(usuario.empresaId, ahora);
  if (recientes.length >= POR_HORA) return { ok: false, mensaje: "Pediste varios códigos seguidos. Espera una hora y vuelve a intentarlo." };
  if (recientes[0] && ahora.getTime() - recientes[0].creadoEn.getTime() < ESPERA_MS) return { ok: false, mensaje: "Espera un minuto antes de pedir otro código." };

  const id = randomUUID();
  const codigo = nuevoCodigo();
  const db = await bd();
  await db.insert(contratos).values({
    id,
    empresaId: usuario.empresaId,
    usuarioId: usuario.id,
    version: VERSION,
    razonSocial: v.datos.razonSocial,
    firmante: v.datos.representante,
    texto: textoContrato(v.datos, usuario.email),
    firma: entrada.firma,
    correo: usuario.email,
    codigoHash: huellaCodigo(id, codigo),
    codigoVenceEn: new Date(ahora.getTime() + MINUTOS_CODIGO * 60_000),
    creadoEn: ahora,
  });
  if (!(await enviar({ tipo: "codigo", correo: usuario.email, empresa: v.datos.razonSocial, codigo }))) {
    await db.delete(contratos).where(and(eq(contratos.id, id), isNull(contratos.firmadoEn)));
    return { ok: false, mensaje: "No pudimos enviarte el código. Inténtalo de nuevo en un momento." };
  }
  return { ok: true, id };
}

/** Paso 2: con el código correcto, el contrato queda firmado y ya no se puede cambiar (lo impide también la base). */
export async function terminarFirma(usuario: Usuario, id: string, codigo: string, origen: { ip: string; navegador: string }, ahora = new Date(), enviar = enviarCorreo): Promise<ResultadoContrato> {
  const limpio = String(codigo ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(limpio)) return { ok: false, mensaje: "El código tiene 6 números." };
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(id))) return { ok: false, mensaje: "Pide un código nuevo." };
  if ((await contratoFirmado())?.version === VERSION) return YA_FIRMADO;
  const db = await bd();
  // El intento se cuenta en la misma consulta que lo lee: probar muchos códigos a la vez no da intentos de más.
  const [c] = await db
    .update(contratos)
    .set({ intentos: sql`${contratos.intentos} + 1` })
    .where(and(eq(contratos.id, id), eq(contratos.empresaId, usuario.empresaId), eq(contratos.usuarioId, usuario.id), isNull(contratos.firmadoEn), gt(contratos.codigoVenceEn, ahora), lt(contratos.intentos, MAX_INTENTOS)))
    .returning();
  if (!c) return { ok: false, mensaje: "Ese código ya venció o se usó varias veces. Pide uno nuevo." };
  if (c.version !== VERSION) return { ok: false, mensaje: "El contrato cambió. Recarga la página para ver el nuevo." };
  if (!codigoCorrecto(c.id, limpio, c.codigoHash)) {
    const quedan = MAX_INTENTOS - c.intentos;
    return { ok: false, mensaje: quedan > 0 ? `El código no coincide. Te ${quedan === 1 ? "queda 1 intento" : `quedan ${quedan} intentos`}.` : "El código no coincide. Pide uno nuevo." };
  }
  const huella = huellaDocumento({ ...c, usuarioId: usuario.id, ...origen, firmadoEn: ahora });
  // El índice único (una firma por empresa y versión) decide si dos personas confirman a la vez.
  const [listo] = await db
    .update(contratos)
    .set({ firmadoEn: ahora, ...origen, huella })
    .where(and(eq(contratos.id, c.id), isNull(contratos.firmadoEn)))
    .returning({ id: contratos.id })
    .catch(async (e: unknown) => {
      if ((await contratoFirmado())?.version === VERSION) return [];
      throw e;
    });
  if (!listo) return YA_FIRMADO;
  await Promise.all([enviar({ tipo: "firmado", correo: c.correo, empresa: c.razonSocial, contratoId: c.id, huella }), avisarAlEquipo(`Contrato firmado: ${c.razonSocial}, por ${c.firmante}.`)]);
  return { ok: true, id: c.id };
}
