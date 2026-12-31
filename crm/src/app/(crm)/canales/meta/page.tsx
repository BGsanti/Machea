import type { Metadata } from "next";
import Link from "next/link";
import { requerirPagina } from "@/auth/sesion";
import { dinero } from "@/crm/canales/dinero";
import { raizPublica } from "@/crm/conexiones/raiz";
import { Copiable } from "@/crm/catalogo/ui/conectar-formulario";
import { appDePixel } from "@/crm/facebook/graph";
import { conexionVisible, TEXTO_AVISO, ultimosEnvios } from "@/crm/meta/conexion";
import { cuentasParaElegir } from "@/crm/meta/cuentas";
import { describirPaso, EVENTOS_SUGERIDOS, PASOS, reglasDe, type Regla } from "@/crm/meta/reglas";
import { saludDeMeta } from "@/crm/meta/salud";
import { ConexionMeta } from "@/crm/meta/ui/conexion-meta";
import { BotonReintentar, CalidadSegunMeta, EventosMeta } from "@/crm/meta/ui/eventos";
import { obtenerConfiguracion } from "@/crm/servidor/consultas";
import { Tarjeta } from "@/ui/basicos";
import { Icono } from "@/ui/icono";
import { IconoMarca } from "@/ui/marca-app";

export const metadata: Metadata = { title: "Meta: píxel y eventos" };

const FECHA = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
/** Con menos de esto a la semana, Meta no alcanza a aprender de un evento. */
const MINIMO_SEMANA = 50;
const FACEBOOK: Record<string, string> = {
  no: "No se pudo abrir Facebook desde aquí.",
  vencio: "Pasó mucho tiempo. Vuelve a entrar con Facebook.",
  cancelo: "Cancelaste en Facebook. No se conectó nada.",
  fallo: "Facebook no completó la conexión. Intenta de nuevo.",
};

function valorDe(r: Regla, moneda: string): string {
  if (r.valorTipo === "importe") return "con el valor de la oportunidad";
  return r.valorTipo === "fijo" && r.valorFijo !== null ? `vale ${dinero(r.valorFijo, moneda)}` : "";
}

/** El evento más cercano a la venta que ya junta lo que Meta necesita para aprender. */
function eventoParaOptimizar(reglas: Regla[], ok: Map<string, number>): string | null {
  const orden = ["Purchase", "Schedule", "LeadCaliente", "LeadCalificado", "Lead"];
  return orden.find((e) => (e === "Lead" || reglas.some((r) => r.evento === e && r.activa)) && (ok.get(e) ?? 0) >= (MINIMO_SEMANA * 30) / 7) ?? null;
}

export default async function PaginaMeta({ searchParams }: { searchParams: Promise<{ facebook?: string }> }) {
  const usuario = await requerirPagina("configurar");
  const id = usuario.empresaId;
  const [conexion, reglas, salud, envios, config, eleccion, q] = await Promise.all([conexionVisible(id), reglasDe(id), saludDeMeta(id), ultimosEnvios(id, 12), obtenerConfiguracion(), cuentasParaElegir(id), searchParams]);
  const cuenta = new Map(salud.eventos.map((e) => [e.evento, e]));
  const mejor = eventoParaOptimizar(reglas, new Map(salud.eventos.map((e) => [e.evento, e.ok])));
  const pendientes = salud.eventos.reduce((n, e) => n + e.fallo + e.enCola, 0);
  const avisoFacebook = FACEBOOK[q.facebook ?? ""];
  const script = conexion && config.catalogoSlug ? `<script src="${raizPublica()}/api/captar/${config.catalogoSlug}/script.js" defer></script>` : null;

  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="animate-subir mx-auto max-w-4xl space-y-4">
        <header>
          <Link href="/canales" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
            <Icono nombre="ChevronLeft" className="size-4" /> Canales
          </Link>
          <h1 className="mt-1 text-xl font-semibold text-slate-800">Meta: píxel y eventos</h1>
          <p className="mt-0.5 text-sm text-slate-500">Tu CRM le cuenta a Meta quién avanzó, y tus anuncios buscan más personas así.</p>
        </header>
        {avisoFacebook ? <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">{avisoFacebook}</p> : null}

        <Tarjeta titulo={eleccion ? "Elige tu píxel" : "Conexión"} icono={<IconoMarca marca="meta" className="size-5" />}>
          <ConexionMeta
            key={conexion?.pixelId ?? "nueva"}
            conexion={
              conexion && {
                pixelId: conexion.pixelId,
                activo: conexion.activo,
                codigoPrueba: conexion.codigoPrueba,
                tokenFinal: conexion.tokenFinal,
                ultimoEnvio: conexion.ultimoEnvioEn ? FECHA.format(conexion.ultimoEnvioEn) : null,
                ultimoError: conexion.ultimoError,
                incluirRegistrados: conexion.incluirRegistrados,
                aviso: conexion.avisoPrivacidad ? `${conexion.avisoPrivacidad.nombre} confirmó el aviso de privacidad el ${FECHA.format(new Date(conexion.avisoPrivacidad.en))}` : null,
              }
            }
            textoAviso={TEXTO_AVISO}
            empresa={config.nombreEmpresa}
            urlFacebook={appDePixel() ? `${raizPublica()}/api/facebook/iniciar?para=pixel` : null}
            eleccion={eleccion}
          />
        </Tarjeta>

        <Tarjeta titulo="Eventos" icono={<Icono nombre="Zap" className="size-4 text-slate-500" />}>
          <EventosMeta
            puedeProbar={Boolean(conexion?.activo && conexion.codigoPrueba)}
            pasos={PASOS}
            sugeridos={EVENTOS_SUGERIDOS}
            eventos={reglas.map((r) => {
              const s = cuenta.get(r.evento);
              return {
                id: r.id,
                base: r.clave !== null,
                fijo: r.disparador === "lead_nuevo",
                evento: r.evento,
                cuando: describirPaso(r),
                activa: r.activa,
                valorTipo: r.valorTipo,
                valorFijo: r.valorFijo,
                valorTexto: valorDe(r, config.moneda),
                esVenta: r.disparador === "oportunidad_etapa",
                ok: s?.ok ?? 0,
                fallo: s?.fallo ?? 0,
                enCola: s?.enCola ?? 0,
              };
            })}
          />
        </Tarjeta>

        {conexion ? (
          <>
            <Tarjeta titulo="Cómo va la señal" icono={<Icono nombre="Activity" className="size-4 text-slate-500" />} acciones={pendientes ? <BotonReintentar /> : null}>
              <div className="space-y-4">
                <p className="text-sm text-slate-700">
                  {mejor ? (
                    <>
                      En tu conjunto de anuncios elige el evento <strong className="font-semibold">{mejor}</strong>: es el más cercano a la venta que ya junta suficientes casos.
                    </>
                  ) : (
                    <>
                      Por ahora optimiza por <strong className="font-semibold">Lead</strong>. Meta recomienda unos {MINIMO_SEMANA} casos por semana para aprender de un evento; cuando uno más cercano a la venta los junte, te lo decimos aquí.
                    </>
                  )}
                </p>
                {salud.datos ? (
                  <dl className="grid grid-cols-3 gap-3">
                    {(
                      [
                        ["Con teléfono", salud.datos.telefono],
                        ["Con correo", salud.datos.correo],
                        ["Con su anuncio", salud.datos.anuncio],
                      ] as const
                    ).map(([t, v]) => (
                      <div key={t}>
                        <dt className="text-xs text-slate-500">{t}</dt>
                        <dd className="text-lg font-semibold text-slate-900 tabular-nums">{v}%</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-sm text-slate-500">Todavía no ha salido ningún lead hacia Meta.</p>
                )}
                {salud.datos ? <p className="text-xs text-slate-500">De los {salud.datos.leads} leads avisados en 30 días. Mientras más datos lleva cada uno, más fácil lo reconoce Meta.</p> : null}
                <CalidadSegunMeta />
              </div>
            </Tarjeta>

            <Tarjeta titulo="En tu sitio web" icono={<Icono nombre="Code" className="size-4 text-slate-500" />}>
              {script ? (
                <>
                  <Copiable texto={script} etiqueta="El script" />
                  <p className="mt-2 text-xs text-slate-500">
                    Pégalo una vez antes de &lt;/body&gt;. Pregunta a quien visita si acepta las cookies; si acepta, pone el píxel. Recuerda de qué anuncio llegó cada visita, cuenta los toques a WhatsApp y manda el lead. Si tu sitio ya tiene ese píxel, no se duplica. Las páginas y formularios de Machea ya lo traen.
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-600">
                  Primero activa «Conecta el formulario que ya tienes en tu sitio» en{" "}
                  <Link href="/formularios" className="font-medium text-slate-800 underline underline-offset-2">
                    Formularios
                  </Link>
                  : ahí se crea la dirección de tu empresa.
                </p>
              )}
            </Tarjeta>

            {envios.length ? (
              <Tarjeta titulo="Últimos envíos" icono={<Icono nombre="Clock" className="size-4 text-slate-500" />}>
                <ul className="divide-y divide-slate-100 text-sm">
                  {envios.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5">
                      <span className="font-medium text-slate-800">{e.evento}</span>
                      <span className={e.estado === "error" ? "text-xs text-rose-700" : "text-xs text-slate-500"}>{e.estado === "ok" ? "Recibido" : e.estado === "prueba" ? "Prueba recibida" : (e.detalle ?? "Falló")}</span>
                      <span className="ml-auto text-xs text-slate-500">{FECHA.format(e.creadoEn)}</span>
                    </li>
                  ))}
                </ul>
              </Tarjeta>
            ) : null}
          </>
        ) : null}
      </div>
    </main>
  );
}
