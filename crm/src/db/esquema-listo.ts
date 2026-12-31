import { sql } from "drizzle-orm";
import type { BaseDatos } from "./cliente";

/**
 * Comprueba que la base de datos tenga el esquema que este código espera. En producción las migraciones las corre una
 * persona ANTES de subir el código (pnpm db:migrar + select crm.cerrar_tablas();), y el rol del CRM no puede leer la
 * tabla de migraciones de Drizzle: por eso se «sondea» lo más nuevo de cada migración con un select que no trae filas.
 * Si falta algo, el CRM muestra una pantalla de «Actualizando» con los pasos, en vez de un error confuso.
 *
 * AL AGREGAR UNA MIGRACIÓN: sumar aquí una sonda con lo nuevo que trae.
 */
const SONDAS: { migracion: string; consulta: string }[] = [
  { migracion: "0002_perfiles_catalogo_formularios", consulta: "select perfil from crm.configuracion limit 0" },
  { migracion: "0003_equipo_reparto", consulta: "select reparto, sla_minutos from crm.configuracion limit 0" },
  { migracion: "0003_equipo_reparto", consulta: "select activo, recibe_leads from crm.usuarios limit 0" },
  { migracion: "0003_equipo_reparto", consulta: "select asignado_en, primer_contacto_en from crm.candidatos limit 0" },
  { migracion: "0003_equipo_reparto", consulta: "select hash from crm.invitaciones limit 0" },
  { migracion: "0005_catalogo_desde_archivo", consulta: "select marca_colores, logo_llave, logo_tipo, catalogo_slug from crm.configuracion limit 0" },
  { migracion: "0005_catalogo_desde_archivo", consulta: "select localidad, habitaciones, banos, amenidades, operacion, slug, motivo_fuera_del_match from crm.proyectos limit 0" },
  { migracion: "0005_catalogo_desde_archivo", consulta: "select llave from crm.fotos_proyecto limit 0" },
  { migracion: "0006_formulario_de_proyecto", consulta: "select formulario_proyecto_id from crm.configuracion limit 0" },
  { migracion: "0007_match_del_crm", consulta: "select match_preguntas from crm.configuracion limit 0" },
  { migracion: "0007_match_del_crm", consulta: "select tipo, ip_hash from crm.eventos_quiz limit 0" },
  { migracion: "0008_tipografia_de_la_marca", consulta: "select marca_fuente from crm.configuracion limit 0" },
  { migracion: "0009_prueba_gratis", consulta: "select prueba_leads_max, prueba_vence_en from crm.empresas limit 0" },
  { migracion: "0010_bienvenida", consulta: "select onboarding, onboarding_en from crm.configuracion limit 0" },
  { migracion: "0011_meta_pixel", consulta: "select atribucion from crm.candidatos limit 0" },
  { migracion: "0011_meta_pixel", consulta: "select pixel_id, token_cifrado, activo from crm.meta_conexiones limit 0" },
  { migracion: "0011_meta_pixel", consulta: "select evento, event_id, estado from crm.meta_envios limit 0" },
  { migracion: "0012_canales", consulta: "select canal_id, canal_motivo, campana from crm.candidatos limit 0" },
  { migracion: "0012_canales", consulta: "select codigo, clave from crm.canales limit 0" },
  { migracion: "0012_canales", consulta: "select entrada, motivo from crm.toques_lead limit 0" },
  { migracion: "0012_canales", consulta: "select total from crm.clics_canal limit 0" },
  { migracion: "0012_canales", consulta: "select valor from crm.gastos_canal limit 0" },
  { migracion: "0012_canales", consulta: "select proximo_intento_en, momento from crm.meta_envios limit 0" },
  { migracion: "0013_conexiones", consulta: "select migrado_de, no_contactar from crm.candidatos limit 0" },
  { migracion: "0013_conexiones", consulta: "select cursor, autorizacion from crm.conexiones_externas limit 0" },
  { migracion: "0013_conexiones", consulta: "select huella from crm.contactos_externos limit 0" },
  { migracion: "0013_conexiones", consulta: "select pagina_id from crm.facebook_paginas limit 0" },
  { migracion: "0013_conexiones", consulta: "select leadgen_id from crm.facebook_leads limit 0" },
  { migracion: "0013_conexiones", consulta: "select escribir from crm.mcp_accesos limit 0" },
  { migracion: "0013_conexiones", consulta: "select hash from crm.mcp_tokens limit 0" },
  { migracion: "0013_conexiones", consulta: "select herramienta from crm.mcp_acciones limit 0" },
  { migracion: "0014_prospeccion", consulta: "select clave, proximo_en, con_camila_en from crm.prospectos limit 0" },
  { migracion: "0014_prospeccion", consulta: "select cargo from crm.prospecto_personas limit 0" },
  { migracion: "0014_prospeccion", consulta: "select resultado from crm.prospecto_contactos limit 0" },
  { migracion: "0015_responsables_por_canal", consulta: "select prospeccion from crm.configuracion limit 0" },
  { migracion: "0016_creditos", consulta: "select plan, creditos_mes from crm.empresas limit 0" },
  { migracion: "0016_creditos", consulta: "select referencia, creditos from crm.consumos_credito limit 0" },
  { migracion: "0017_contratos", consulta: "select huella, firmado_en from crm.contratos limit 0" },
  { migracion: "0018_eventos_meta", consulta: "select aviso_privacidad, incluir_registrados from crm.meta_conexiones limit 0" },
  { migracion: "0018_eventos_meta", consulta: "select disparador, valor_tipo from crm.meta_reglas limit 0" },
  { migracion: "0018_eventos_meta", consulta: "select vence_en from crm.meta_cuentas limit 0" },
  { migracion: "0019_automatizaciones_y_pauta", consulta: "select automatizaciones from crm.configuracion limit 0" },
  { migracion: "0019_automatizaciones_y_pauta", consulta: "select documentos from crm.candidatos limit 0" },
  { migracion: "0019_automatizaciones_y_pauta", consulta: "select impresiones, origen, campana_externa_id from crm.gastos_canal limit 0" },
  { migracion: "0019_automatizaciones_y_pauta", consulta: "select comision_ventas from crm.configuracion limit 0" },
];

export class EsquemaIncompleto extends Error {
  constructor(
    public migracion: string,
    /** «migrar»: falta correr pnpm db:migrar. «permisos»: falta select crm.cerrar_tablas(). */
    public paso: "migrar" | "permisos",
  ) {
    super(
      paso === "migrar"
        ? `Falta aplicar la migración ${migracion}: correr «pnpm db:migrar» en crm/ y luego «select crm.cerrar_tablas();».`
        : `El rol del CRM no puede leer lo que trae ${migracion}: correr «select crm.cerrar_tablas();» en Supabase.`,
    );
    this.name = "EsquemaIncompleto";
  }
}

export function esEsquemaIncompleto(e: unknown): e is EsquemaIncompleto {
  return e instanceof Error && e.name === "EsquemaIncompleto";
}

const codigoDe = (e: unknown): string | undefined => {
  const c = e as { code?: string; cause?: { code?: string } } | null;
  return c?.code ?? c?.cause?.code;
};

let verificado = false;

/** Lanza `EsquemaIncompleto` si falta algo. Cuando todo está, no vuelve a consultar (hasta que se reinicie la instancia). */
export async function verificarEsquema(db: BaseDatos): Promise<void> {
  if (verificado) return;
  // Al compilar (next build) no hay base de datos que consultar: el build nunca debe conectarse a ella. La verificación
  // corre con las peticiones reales, no al prerenderizar.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  for (const s of SONDAS) {
    try {
      await db.execute(sql.raw(s.consulta));
    } catch (e) {
      const c = codigoDe(e);
      if (c === "42703" || c === "42P01") throw new EsquemaIncompleto(s.migracion, "migrar");
      if (c === "42501") throw new EsquemaIncompleto(s.migracion, "permisos");
      throw e;
    }
  }
  verificado = true;
}
