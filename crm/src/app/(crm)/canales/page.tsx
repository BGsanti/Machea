import clsx from "clsx";
import type { Metadata } from "next";
import Link from "next/link";
import { requerirPagina } from "@/auth/sesion";
import { asegurarCanalesBase, leadsPorCanal, listarCanales } from "@/crm/canales/datos";
import { informeDeCanales } from "@/crm/canales/informe";
import { indicadores, veces } from "@/crm/canales/indicadores";
import { gastosRecientes, pautaImportada, senalMeta } from "@/crm/canales/panel";
import { ImportarPauta } from "@/crm/canales/ui/pauta";
import { scriptDeGmail } from "@/crm/canales/portal";
import { CANALES_CONOCIDOS, esTipoCanal, PERIODOS_CANALES } from "@/crm/canales/tipos";
import { BotonNuevoCanal, Inversion, ListaCanales, PegarAviso } from "@/crm/canales/ui/administrar";
import { dinero } from "@/crm/canales/dinero";
import { RendimientoCampanas, RendimientoCanales, RendimientoProyectos, type NombresCanal } from "@/crm/canales/ui/rendimiento";
import { ScriptPortales } from "@/crm/canales/ui/script-portales";
import { marcaDeLaEmpresa } from "@/crm/catalogo/datos";
import { urlDelMatch } from "@/crm/catalogo/ui/publico";
import { fechaLocal } from "@/crm/fechas";
import { conexionVisible } from "@/crm/meta/conexion";
import { claveDeCaptacion } from "@/crm/quiz/captacion";
import { obtenerConfiguracion } from "@/crm/servidor/consultas";
import { Insignia, Tarjeta } from "@/ui/basicos";
import { EnlaceBoton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { IconoMarca } from "@/ui/marca-app";

export const metadata: Metadata = { title: "Canales" };

const N = new Intl.NumberFormat("es-CO");

const PASOS_META = [
  ["Lead", "Llegaron"],
  ["LeadCalificado", "Calificados"],
  ["Schedule", "Agendaron"],
  ["Purchase", "Compraron"],
] as const;

/** Por dónde llega cada lead, qué campaña trae los que sí agendan y los enlaces para no tener que adivinarlo. */
export default async function PaginaCanales({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const usuario = await requerirPagina("formularios");
  const pedido = Number((await searchParams).dias);
  const dias = PERIODOS_CANALES.find((p) => p === pedido) ?? 30;
  await asegurarCanalesBase(usuario.empresaId);
  const [informe, canales, leads, gastos, importada, senal, meta, marca, config] = await Promise.all([
    informeDeCanales(dias),
    listarCanales(usuario.empresaId),
    leadsPorCanal(usuario.empresaId),
    gastosRecientes(usuario.empresaId),
    pautaImportada(usuario.empresaId),
    senalMeta(usuario.empresaId, dias),
    conexionVisible(usuario.empresaId),
    marcaDeLaEmpresa(),
    obtenerConfiguracion(),
  ]);
  const slug = marca.catalogoSlug;
  const admin = usuario.rol === "admin";
  const t = informe.total;
  const identificados = t.leads ? Math.round(((t.leads - informe.sinIdentificar) / t.leads) * 100) : null;
  const nombres: NombresCanal = Object.fromEntries(canales.map((c) => [c.id, { nombre: c.nombre, tipo: esTipoCanal(c.tipo) ? c.tipo : "otro", clave: c.clave }]));
  const cifras = [
    ["Leads", N.format(t.leads), null],
    ["Sabemos de dónde vienen", identificados === null ? "—" : identificados === 0 && t.leads > informe.sinIdentificar ? "<1%" : `${identificados}%`, informe.sinIdentificar ? `${N.format(informe.sinIdentificar)} sin identificar` : null],
    ["Con cita", N.format(t.citas), t.leads ? `${Math.round((t.citas / t.leads) * 100)}% de los leads` : null],
    ["Costo por cita", informe.costoPorCita === null ? "—" : dinero(informe.costoPorCita, config.moneda), t.gasto === null ? "Anota tu inversión abajo" : informe.costoPorCita === null ? "Aún sin citas de lo pagado" : "Solo canales con inversión"],
  ] as const;
  // La segunda fila solo aparece cuando hay inversión. Se calcula con los canales pagados: lo que llega gratis no abarata.
  const i = indicadores(informe.pagado, informe.comision);
  const plata = (v: number | null) => (v === null ? "—" : dinero(v, config.moneda));
  const inversion =
    t.gasto === null
      ? []
      : ([
          ["Inversión", plata(t.gasto), `${dias} días`],
          ["Costo por lead", plata(i.porLead), null],
          ["Costo por calificado", plata(i.porCalificado), informe.pagado.calificados ? null : "Aún sin calificados de lo pagado"],
          ["Retorno", veces(i.retorno), informe.comision === null ? "Di abajo cuánto ganas por venta" : i.retorno === null ? "Aún sin ventas de lo pagado" : "Ganado por cada peso invertido"],
        ] as const);

  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="animate-subir mx-auto max-w-5xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div>
            <h1 className="text-xl font-semibold text-slate-800">Canales</h1>
            <p className="mt-0.5 text-sm text-slate-500">Por dónde llega cada lead y qué campaña trae los que sí agendan.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <PegarAviso />
            <BotonNuevoCanal />
          </div>
        </header>

        <nav aria-label="Periodo" className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm">
          {PERIODOS_CANALES.map((p) => (
            <Link
              key={p}
              href={`?dias=${p}`}
              replace
              scroll={false}
              aria-current={p === dias ? "true" : undefined}
              className={clsx("rounded-md px-3 py-1 text-xs font-medium transition-colors duration-150", p === dias ? "bg-riel text-white shadow-sm" : "text-slate-600 hover:bg-slate-100")}
            >
              {p} días
            </Link>
          ))}
        </nav>

        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[...cifras, ...inversion].map(([etiqueta, valor, nota]) => (
            <div key={etiqueta} className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <dt className="text-xs text-slate-500">{etiqueta}</dt>
              <dd className="mt-1 text-2xl font-semibold text-slate-900">{valor}</dd>
              {nota ? <dd className="text-xs text-slate-500">{nota}</dd> : null}
            </div>
          ))}
        </dl>

        <Tarjeta titulo="Qué trae cada canal" icono={<Icono nombre="Share2" className="size-4 text-slate-500" />}>
          <RendimientoCanales filas={informe.porCanal} nombres={nombres} moneda={config.moneda} comision={informe.comision} />
          <p className="mt-3 text-xs text-slate-500">Se cuentan los leads que llegaron en estos {dias} días y hasta dónde han avanzado hoy.</p>
        </Tarjeta>

        <Tarjeta titulo="Campañas" icono={<Icono nombre="Megaphone" className="size-4 text-slate-500" />}>
          <RendimientoCampanas filas={informe.campanas} nombres={nombres} moneda={config.moneda} comision={informe.comision} />
        </Tarjeta>

        {informe.porProyecto.length ? (
          <Tarjeta titulo="Por proyecto o inmueble" icono={<Icono nombre="Building2" className="size-4 text-slate-500" />}>
            <RendimientoProyectos filas={informe.porProyecto} moneda={config.moneda} />
            <p className="mt-3 text-xs text-slate-500">
              Según lo que cada persona dijo que le interesa. La inversión es un estimado: lo gastado en cada campaña se reparte entre los interesados que trajo, y lo gastado en campañas sin interesados no
              aparece aquí.
            </p>
          </Tarjeta>
        ) : null}

        <Tarjeta
          titulo="La señal que vuelve a Meta"
          icono={<IconoMarca marca="meta" className="size-5" />}
          acciones={<Insignia color={meta?.activo ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}>{meta?.activo ? "Encendida" : "Sin conectar"}</Insignia>}
        >
          {meta?.activo ? (
            <>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {PASOS_META.map(([evento, etiqueta]) => (
                  <div key={evento} className="rounded-lg bg-slate-50 px-3 py-2">
                    <dt className="text-xs text-slate-500">{etiqueta}</dt>
                    <dd className="text-lg font-semibold text-slate-900 tabular-nums">{senal.recibidos[evento] ?? 0}</dd>
                    <dd className="text-[11px] text-slate-400">{evento}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-sm text-slate-600">
                Meta ya recibió estos avisos en {dias} días. Para que busque gente que agenda, y no solo que llena el formulario, elige el evento <strong>Schedule</strong> en el conjunto de anuncios cuando tengas suficientes citas.
              </p>
              {senal.enCola ? <p className="mt-2 text-sm text-amber-800">{senal.enCola === 1 ? "1 aviso no llegó y se reintenta solo." : `${senal.enCola} avisos no llegaron y se reintentan solos.`}</p> : null}
              {meta.ultimoError ? <p className="mt-2 text-sm text-red-700">Último problema: {meta.ultimoError}</p> : null}
            </>
          ) : (
            <p className="text-sm text-slate-600">Conecta el píxel de tu empresa y el CRM le contará a Meta quién llegó, quién agendó y quién compró. Así tus anuncios buscan más personas como esas.</p>
          )}
          {admin ? (
            <EnlaceBoton href="/configuracion" tamano="sm" icono="Settings" className="mt-3">
              {meta ? "Ver la conexión" : "Conectar Meta"}
            </EnlaceBoton>
          ) : meta?.activo ? null : (
            <p className="mt-2 text-xs text-slate-500">Lo conecta el dueño de la cuenta en Configuración.</p>
          )}
        </Tarjeta>

        <Tarjeta titulo="Tus canales" icono={<Icono nombre="Link2" className="size-4 text-slate-500" />}>
          <ListaCanales
            urlFormulario={slug ? urlDelMatch(slug) : null}
            canales={canales.map((c) => ({
              id: c.id,
              nombre: c.nombre,
              tipo: esTipoCanal(c.tipo) ? c.tipo : "otro",
              clave: c.clave,
              codigo: c.codigo,
              activo: c.activo,
              whatsapp: c.whatsapp,
              mensaje: c.mensaje,
              notas: c.notas,
              leads: leads.get(c.id) ?? 0,
            }))}
          />
        </Tarjeta>

        <Tarjeta titulo="Inversión" icono={<Icono nombre="CircleDollarSign" className="size-4 text-slate-500" />}>
          <p className="mb-3 text-sm text-slate-600">Con lo que gastaste verás cuánto te cuesta cada lead y cada cita, por canal y por campaña.</p>
          <ImportarPauta importada={importada} comision={informe.comision} moneda={config.moneda} />
          <p className="mt-4 mb-2 text-sm font-medium text-slate-800">O anótalo a mano (volantes, vallas, portales…)</p>
          <Inversion canales={canales.map((c) => ({ id: c.id, nombre: c.nombre }))} gastos={gastos} moneda={config.moneda} hoy={fechaLocal()} />
        </Tarjeta>

        {admin && slug ? (
          <Tarjeta titulo="Que los avisos de los portales entren solos" icono={<Icono nombre="Mail" className="size-4 text-slate-500" />}>
            <ScriptPortales
              ruta={`/api/captar/${slug}/correo?clave=${claveDeCaptacion(slug)}`}
              plantilla={scriptDeGmail("__URL__", CANALES_CONOCIDOS.filter((c) => c.tipo === "portal").flatMap((c) => c.sitios ?? []))}
            />
          </Tarjeta>
        ) : null}
      </div>
    </main>
  );
}
