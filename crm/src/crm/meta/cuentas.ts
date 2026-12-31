import { and, eq, gt } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { metaCuentas } from "@/db/esquema";
import { appDePixel, cuentasPublicitarias, ErrorFacebook, type CuentaPublicitaria } from "../facebook/graph";
import { crearPixelEnCuenta, type Fetch } from "./capi";
import { cifrar, descifrar } from "./cifrado";
import { guardarConexion, type EntradaConexion, type ResultadoGuardar } from "./conexion";

/** Elegir o crear el píxel entrando con Facebook, sin copiar ningún token. Solo aparece cuando existe META_PIXEL_CONFIG_ID. */
const UNA_HORA = 3_600_000;

/** El permiso queda guardado una hora, cifrado, mientras la persona elige. */
export async function guardarPermisoDeCuentas(empresaId: string, token: string): Promise<void> {
  const db = await bd();
  const valores = { tokenCifrado: cifrar(token), venceEn: new Date(Date.now() + UNA_HORA) };
  await db.insert(metaCuentas).values({ empresaId, ...valores }).onConflictDoUpdate({ target: metaCuentas.empresaId, set: valores });
}

async function permiso(empresaId: string): Promise<string | null> {
  const db = await bd();
  const [f] = await db.select().from(metaCuentas).where(and(eq(metaCuentas.empresaId, empresaId), gt(metaCuentas.venceEn, new Date())));
  return f ? descifrar(f.tokenCifrado) : null;
}

export async function olvidarPermiso(empresaId: string): Promise<void> {
  const db = await bd();
  await db.delete(metaCuentas).where(eq(metaCuentas.empresaId, empresaId));
}

/** Las cuentas y píxeles para elegir, o null si no hay un permiso pendiente. */
export async function cuentasParaElegir(empresaId: string): Promise<{ cuentas: CuentaPublicitaria[]; error: string | null } | null> {
  const app = appDePixel();
  const token = app && (await permiso(empresaId));
  if (!app || !token) return null;
  try {
    return { cuentas: await cuentasPublicitarias(app, token), error: null };
  } catch (e) {
    return { cuentas: [], error: e instanceof ErrorFacebook ? e.message : "Facebook no respondió. Intenta de nuevo." };
  }
}

/** Conecta el píxel elegido (o crea uno en esa cuenta). Lo elegido se comprueba contra lo que Facebook dice que es de la persona. */
export async function conectarElegido(empresaId: string, o: { cuentaId: string; pixelId: string | null; nombre: string; confirma: EntradaConexion["confirma"] }, http?: Fetch): Promise<ResultadoGuardar> {
  if (!o.confirma) return { ok: false, error: "Marca la casilla del aviso de privacidad: sin eso no se pueden mandar datos de tus clientes a Meta." };
  const lista = await cuentasParaElegir(empresaId);
  const token = await permiso(empresaId);
  if (!lista || !token) return { ok: false, error: "Pasó más de una hora. Vuelve a entrar con Facebook." };
  if (lista.error) return { ok: false, error: lista.error };
  const cuenta = lista.cuentas.find((c) => c.id === o.cuentaId);
  if (!cuenta || (o.pixelId && !cuenta.pixeles.some((p) => p.id === o.pixelId))) return { ok: false, error: "Elige un píxel de la lista." };
  let pixelId = o.pixelId;
  if (!pixelId) {
    const r = await crearPixelEnCuenta({ cuentaPublicitariaId: cuenta.id, token, nombre: o.nombre, http });
    if (!r.ok) return r;
    pixelId = r.pixelId;
  }
  const r = await guardarConexion(empresaId, { pixelId, token, codigoPrueba: "", confirma: o.confirma });
  if (r.ok) await olvidarPermiso(empresaId);
  return r;
}
