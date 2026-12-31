import { and, eq, inArray } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { gastosCanal } from "@/db/esquema";
import { asegurarCanal } from "./datos";
import { ErrorPauta, type FilaPauta } from "./pauta";

/**
 * Guardar lo importado de Ads Manager en la inversión del canal de Meta. Cada campaña del archivo reemplaza lo que ya se había
 * importado de ella en esas fechas, así que subir dos veces lo mismo no duplica. Lo anotado a mano no se toca.
 */

const POR_TANDA = 500;

export async function guardarPauta(empresaId: string, usuarioId: string, filas: FilaPauta[]) {
  const canalId = await asegurarCanal(empresaId, "meta_ads");
  if (!canalId) throw new ErrorPauta("No pudimos preparar el canal de Meta.");
  const db = await bd();
  return db.transaction(async (tx) => {
    const ya = await tx.select().from(gastosCanal).where(and(eq(gastosCanal.empresaId, empresaId), eq(gastosCanal.canalId, canalId)));
    const reemplazar: string[] = [];
    for (const g of ya) {
      if (g.origen !== "meta_csv") continue;
      const suyas = filas.filter((f) => (g.campanaExternaId && f.campanaId ? g.campanaExternaId === f.campanaId : g.campana === f.campana));
      if (!suyas.length) continue;
      const desde = suyas.map((f) => f.desde).sort()[0]!;
      const hasta = suyas.map((f) => f.hasta).sort().at(-1)!;
      if (g.hasta < desde || g.desde > hasta) continue;
      if (g.desde < desde || g.hasta > hasta) {
        throw new ErrorPauta(`Ya importaste «${g.campana}» del ${g.desde} al ${g.hasta} y este archivo no trae ese mismo periodo completo, así que se sumaría dos veces. Descárgalo con desglose por día, o borra lo importado y súbelo otra vez.`);
      }
      reemplazar.push(g.id);
    }
    if (reemplazar.length) await tx.delete(gastosCanal).where(and(eq(gastosCanal.empresaId, empresaId), inArray(gastosCanal.id, reemplazar)));

    for (let i = 0; i < filas.length; i += POR_TANDA) {
      await tx.insert(gastosCanal).values(
        filas.slice(i, i + POR_TANDA).map((f) => ({
          empresaId,
          canalId,
          campana: f.campana,
          conjunto: f.conjunto,
          anuncio: f.anuncio,
          campanaExternaId: f.campanaId,
          conjuntoExternoId: f.conjuntoId,
          anuncioExternoId: f.anuncioId,
          desde: f.desde,
          hasta: f.hasta,
          valor: f.gasto,
          impresiones: f.impresiones,
          clics: f.clics,
          alcance: f.alcance,
          origen: "meta_csv" as const,
          creadoPorId: usuarioId,
        })),
      );
    }

    const desde = filas.map((f) => f.desde).sort()[0]!;
    const hasta = filas.map((f) => f.hasta).sort().at(-1)!;
    return {
      filas: filas.length,
      reemplazadas: reemplazar.length,
      // Si además anotó a mano la pauta de Meta de esos días, quedaría contada dos veces: la pantalla lo avisa.
      manualesEnEsasFechas: ya.filter((g) => g.origen === "manual" && g.desde <= hasta && g.hasta >= desde).length,
      desde,
      hasta,
    };
  });
}
