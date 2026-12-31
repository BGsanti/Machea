import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, eq, gte, lt, ne, notInArray, sql, sum } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { empresaActual } from "@/db/empresa";
import { candidatos, casos, eventos, formularios, oportunidades, tareas } from "@/db/esquema";
import { puede, soloVeLoSuyo } from "@/auth/permisos";
import { whatsappDeTareas } from "../automatizaciones/referidos";
import type { Usuario } from "@/auth/sesion";
import { Tarjeta } from "@/ui/basicos";
import { Icono, IconoObjeto } from "@/ui/icono";
import { appDeObjeto, enlaceRegistro } from "../apps";
import { fechaLocal, inicioMes, ZONA_HORARIA } from "../fechas";
import { formatoFechaHora, formatoMoneda } from "../formato";
import { obtenerObjeto } from "../objetos";
import { etapasCerradas } from "../opciones";
import { perfilDe } from "../perfiles";
import { obtenerConfiguracion, obtenerPreferencias } from "../servidor/consultas";
import { recientes } from "../servidor/repositorio";
import { periodoDe, resumenPanel } from "../servidor/panel";
import { EncabezadoInicio } from "./encabezado-inicio";
import { ListaParaHoy } from "./inicio-hoy";
import { PaginaMiDia } from "./mi-dia";
import { AvisoLeadsAtascados } from "./leads-atascados";
import { calificadosSinCita, contarPorCalificar } from "../servidor/calificacion-datos";
import { EmpezarACalificar } from "./calificados-sin-cita";
import { CitasPorCerrar } from "./citas-por-cerrar";
import { citasPorCerrar } from "../servidor/seguimiento-datos";
import { PanelGerente } from "./panel-gerente";
import { PrimerosPasos, type PasoInicial } from "./inicio-cliente";
import { leerAlta, resumenAlta } from "../alta/pasos";
import { PuestaEnMarcha } from "../alta/puesta-en-marcha";
import { TarjetaContrato } from "../contrato/ui/tarjeta";
import { faltaBusinessManager } from "../onboarding/datos";

export async function PaginaInicio({ usuario, app, parametros = {} }: { usuario: Usuario; app: string; parametros?: Record<string, string | string[] | undefined> }) {
  // Un asesor ve «Mi día»: solo lo suyo. El gerente, el dueño y quien solo consulta ven el panel del equipo.
  if (soloVeLoSuyo(usuario.rol)) return <PaginaMiDia usuario={usuario} />;
  const db = await bd();
  const empresaId = await empresaActual();
  const ahora = new Date();
  const en7 = new Date(ahora.getTime() + 7 * 864e5);
  const hoy = fechaLocal();

  const [prefs, config, vistos] = await Promise.all([obtenerPreferencias(usuario.id), obtenerConfiguracion(), recientes(usuario.id, 8)]);

  const perfil = perfilDe(config.perfil);
  // La puesta en marcha (agentes, número, WhatsApp, plantillas) se muestra hasta que todo esté listo.
  const altaGuardada = leerAlta(config.onboarding);
  const alta = Object.keys(altaGuardada).length && !resumenAlta(altaGuardada).completa ? altaGuardada : null;
  const [[conLeads], [conLlamadas], [conEventos], [conTareas], [conFormularios], tareasHoy, citas] = await Promise.all([
    db.select({ n: count() }).from(candidatos).where(eq(candidatos.empresaId, empresaId)),
    db.select({ n: count() }).from(tareas).where(and(eq(tareas.empresaId, empresaId), eq(tareas.tipo, "llamada"))),
    db.select({ n: count() }).from(eventos).where(eq(eventos.empresaId, empresaId)),
    db.select({ n: count() }).from(tareas).where(eq(tareas.empresaId, empresaId)),
    db.select({ n: count() }).from(formularios).where(eq(formularios.empresaId, empresaId)),
    db
      .select({ id: tareas.id, asunto: tareas.asunto, fechaVencimiento: tareas.fechaVencimiento, prioridad: tareas.prioridad })
      .from(tareas)
      .where(
        and(
          eq(tareas.empresaId, empresaId),
          eq(tareas.propietarioId, usuario.id),
          ne(tareas.estado, "completada"),
          sql`${tareas.fechaVencimiento} <= ${hoy}::date`,
        ),
      )
      .orderBy(tareas.fechaVencimiento)
      .limit(50),
    db
      .select({ id: eventos.id, asunto: eventos.asunto, inicio: eventos.inicio })
      .from(eventos)
      .where(and(eq(eventos.empresaId, empresaId), eq(eventos.propietarioId, usuario.id), gte(eventos.fin, ahora), lt(eventos.inicio, en7)))
      .orderBy(eventos.inicio)
      .limit(50),
  ]);

  const whatsappHoy = await whatsappDeTareas(empresaId, tareasHoy.map((t) => t.id));

  // Solo pasos que llevan a una sección con botón en la barra: formularios, leads, citas y las tareas del día.
  const paso = {
    formulario: { id: "formulario", titulo: perfil.id === "machea" ? "Crea el formulario de demo" : "Crea tu primer formulario", texto: "Arma las preguntas, pon tu marca y publícalo.", href: "/formularios", icono: "ClipboardList", hecho: (conFormularios?.n ?? 0) > 0 },
    leads: { id: "leads", titulo: perfil.id === "machea" ? "Agrega tus primeros prospectos" : "Agrega tus primeros leads", texto: "Crea uno o importa una lista en CSV.", href: "/ventas/o/candidatos?importar=1", icono: "UserPlus", hecho: (conLeads?.n ?? 0) > 0 },
    llamada: { id: "llamada", titulo: "Califica un lead", texto: "Mira lo que busca y responde si sirve o no.", href: "/calificar", icono: "BadgeCheck", hecho: (conLlamadas?.n ?? 0) > 0 },
    cita: { id: "cita", titulo: "Agenda una cita", texto: "Queda en la agenda, con recordatorio.", href: "/ventas/p/calendario", icono: "CalendarPlus", hecho: (conEventos?.n ?? 0) > 0 },
    tarea: { id: "tarea", titulo: "Crea una tarea de seguimiento", texto: "Te aparece aquí el día que toca.", href: "/ventas/o/tareas?nuevo=1", icono: "ListChecks", hecho: (conTareas?.n ?? 0) > 0 },
  };
  const pasos: PasoInicial[] =
    perfil.id === "machea" ? [paso.formulario, paso.leads, paso.llamada, paso.cita, paso.tarea] : [paso.formulario, paso.leads, paso.llamada, paso.cita];
  const completos = pasos.every((p) => p.hecho);
  const cuentaNueva = (conLeads?.n ?? 0) === 0;
  const primerosPasosOcultos = prefs.sugerenciasOcultas.includes("primeros-pasos");

  const hora = Number(new Intl.DateTimeFormat("es-CO", { timeZone: ZONA_HORARIA, hour: "numeric", hourCycle: "h23" }).format(ahora));
  const saludo = hora < 5 ? "Buenas noches" : hora < 12 ? "Buenos días" : hora < 19 ? "Buenas tardes" : "Buenas noches";

  const dias = periodoDe(parametros.dias);
  const [resumen, porCalificar, sinCita, porCerrar] = await Promise.all([resumenPanel(dias, config.slaMinutos), contarPorCalificar(), calificadosSinCita(6), citasPorCerrar(usuario)]);
  const escribe = puede(usuario.rol, "escribir");
  const sinAsesor = `/ventas/o/candidatos?${new URLSearchParams({ f: JSON.stringify([{ campo: "propietarioId", operador: "vacio" }]) })}`;

  return (
    <div className="space-y-6">
      <EncabezadoInicio
        saludo={saludo}
        nombre={usuario.nombre.split(" ")[0] ?? usuario.nombre}
        resumen={`${config.nombreEmpresa}: ${perfil.inicio.resumen}`}
        accesos={escribe ? perfil.inicio.acciones.map((a) => (cuentaNueva ? a : { ...a, primario: false })) : perfil.inicio.acciones.filter((a) => !a.href.includes("nuevo=1"))}
      />

      {cuentaNueva ? null : (
        <EmpezarACalificar
          total={porCalificar.todos}
          calientes={porCalificar.calientes}
          puede={escribe}
          aviso={
            resumen.totalAtrasados > 0 || resumen.sinAsignar > 0 ? (
              <>
                {resumen.totalAtrasados > 0 ? (
                  <Link href="/ventas/o/candidatos?vista=sin_contactar" className="inline-flex items-center gap-1 font-medium text-rose-700 hover:underline">
                    <Icono nombre="AlarmClock" className="size-3.5" /> {resumen.totalAtrasados.toLocaleString("es-CO")} sin contactar hace más de {resumen.slaMinutos} min
                  </Link>
                ) : null}
                {resumen.sinAsignar > 0 ? (
                  <Link href={sinAsesor} className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline">
                    <Icono nombre="UserX" className="size-3.5" /> {resumen.sinAsignar.toLocaleString("es-CO")} sin asesor
                  </Link>
                ) : null}
              </>
            ) : undefined
          }
        />
      )}

      {escribe ? <CitasPorCerrar citas={porCerrar} /> : null}

      {usuario.rol === "admin" ? <AvisoLeadsAtascados empresaId={empresaId} app={app} /> : null}

      {/* Una cuenta nueva (sin ningún lead) ve primero qué hacer, no una pared de ceros: la guía va arriba y el panel del
          equipo aparece cuando llega el primer lead. Con leads, el panel va primero y la guía queda debajo. */}
      {cuentaNueva ? null : <PanelGerente r={resumen} dias={dias} sinCita={sinCita} />}

      {usuario.rol === "admin" ? <TarjetaContrato /> : null}

      {alta && usuario.rol === "admin" ? <PuestaEnMarcha alta={alta} admin empresa={config.nombreEmpresa} sinBusinessManager={faltaBusinessManager(config.onboarding)} /> : null}

      {completos ? null : <PrimerosPasos pasos={pasos} esAdmin={usuario.rol === "admin"} sinLeads={cuentaNueva} oculto={primerosPasosOcultos} />}

      <div className="escalera grid gap-4 xl:grid-cols-3">
        <Tarjeta titulo="Mis tareas para hoy" icono={<Icono nombre="ListChecks" className="size-4 text-marca-700" />} className="xl:col-span-2" sinRelleno>
          <ListaParaHoy
            hoy={hoy}
            calientes={[]}
            tareas={tareasHoy.map((t) => ({ id: t.id, asunto: t.asunto, fechaVencimiento: t.fechaVencimiento, prioridad: t.prioridad, whatsapp: whatsappHoy[t.id] }))}
          />
        </Tarjeta>

        <div className="space-y-4">
          <Tarjeta
            titulo="Próximas citas"
            icono={<Icono nombre="CalendarDays" className="size-4 text-marca-700" />}
            acciones={
              <Link href="/ventas/p/calendario" className="text-xs text-marca-700 hover:underline">
                Ver agenda
              </Link>
            }
            sinRelleno
          >
            {citas.length === 0 ? (
              <p className="px-4 py-6 text-sm text-slate-500">No tienes citas en los próximos 7 días.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {citas.slice(0, 5).map((e) => (
                  <li key={e.id}>
                    <Link href={enlaceRegistro("eventos", e.id)} className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-slate-50">
                      <span className="min-w-0 truncate text-sm text-slate-800">{e.asunto}</span>
                      <span className="shrink-0 text-xs text-slate-500">{formatoFechaHora(e.inicio)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Tarjeta>

          <Tarjeta titulo="Actividad reciente" icono={<Icono nombre="Clock" className="size-4 text-marca-700" />} sinRelleno>
            {vistos.length === 0 ? (
              <p className="px-4 py-6 text-sm text-slate-500">Los registros que abras aparecerán aquí.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {vistos.map((v) => {
                  const d = obtenerObjeto(v.objeto);
                  return (
                    <li key={`${v.objeto}-${v.id}`}>
                      <Link href={`/${appDeObjeto(v.objeto)}/o/${v.objeto}/${v.id}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-slate-50">
                        {d ? <IconoObjeto icono={d.icono} tamano="sm" /> : null}
                        <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{v.nombre}</span>
                        <span className="text-xs text-slate-400">{d?.etiqueta}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Tarjeta>
        </div>
      </div>
    </div>
  );
}

export async function PaginaInformacionGeneral({ usuario, app }: { usuario: Usuario; app: string }) {
  // El pipeline y los números de toda la empresa no son para un asesor: su pantalla es «Mi día».
  if (soloVeLoSuyo(usuario.rol)) redirect("/inicio");
  const db = await bd();
  const empresaId = await empresaActual();
  const config = await obtenerConfiguracion();
  const hoy = new Date();
  const primeroMes = inicioMes();
  const finSemana = new Date(hoy.getTime() + 7 * 864e5);

  const [[pipeline], [ganado], [abiertos], [casosAbiertos], [paraHoy], proximos, mejores] = await Promise.all([
    db
      .select({ total: sum(oportunidades.importe), n: count() })
      .from(oportunidades)
      .where(and(eq(oportunidades.empresaId, empresaId), notInArray(oportunidades.etapa, etapasCerradas))),
    db
      .select({ total: sum(oportunidades.importe), n: count() })
      .from(oportunidades)
      .where(and(eq(oportunidades.empresaId, empresaId), eq(oportunidades.etapa, "cerrada_ganada"), gte(oportunidades.fechaCierre, primeroMes))),
    db.select({ n: count() }).from(candidatos).where(and(eq(candidatos.empresaId, empresaId), eq(candidatos.convertido, false))),
    db.select({ n: count() }).from(casos).where(and(eq(casos.empresaId, empresaId), ne(casos.estado, "cerrado"))),
    db
      .select({ n: count() })
      .from(tareas)
      .where(and(eq(tareas.empresaId, empresaId), eq(tareas.propietarioId, usuario.id), ne(tareas.estado, "completada"), sql`${tareas.fechaVencimiento} <= ${fechaLocal()}::date`)),
    db
      .select()
      .from(eventos)
      .where(and(eq(eventos.empresaId, empresaId), eq(eventos.propietarioId, usuario.id), gte(eventos.fin, hoy), lt(eventos.inicio, finSemana)))
      .orderBy(eventos.inicio)
      .limit(6),
    db
      .select()
      .from(oportunidades)
      .where(and(eq(oportunidades.empresaId, empresaId), notInArray(oportunidades.etapa, etapasCerradas)))
      .orderBy(sql`${oportunidades.importe} desc nulls last`)
      .limit(6),
  ]);

  const kpis = [
    { etiqueta: "Pipeline abierto", valor: formatoMoneda(Number(pipeline?.total ?? 0), config.moneda), detalle: `${pipeline?.n ?? 0} oportunidades`, icono: "Crown", href: "/ventas/o/oportunidades?vista=abiertas" },
    { etiqueta: "Ganado este mes", valor: formatoMoneda(Number(ganado?.total ?? 0), config.moneda), detalle: `${ganado?.n ?? 0} cerradas`, icono: "CircleCheck", href: "/ventas/o/oportunidades?vista=ganadas" },
    { etiqueta: "Leads abiertos", valor: String(abiertos?.n ?? 0), detalle: "en proceso", icono: "UserPlus", href: "/ventas/o/candidatos" },
    { etiqueta: "Casos abiertos", valor: String(casosAbiertos?.n ?? 0), detalle: "por resolver", icono: "Briefcase", href: "/servicio/o/casos" },
    { etiqueta: "Mis tareas para hoy", valor: String(paraHoy?.n ?? 0), detalle: "incluye vencidas", icono: "ListChecks", href: "/ventas/o/tareas?vista=vencidas" },
  ];

  return (
    <div className="space-y-4">
      <div className="escalera grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {kpis.map((k) => (
          <Link key={k.etiqueta} href={k.href} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-marca-600">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">{k.etiqueta}</span>
              <Icono nombre={k.icono} className="size-4" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-slate-800">{k.valor}</p>
            <p className="text-xs text-slate-500">{k.detalle}</p>
          </Link>
        ))}
      </div>
      <div className="escalera grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="Mis próximas citas (7 días)" icono={<IconoObjeto icono="CalendarDays" tamano="sm" />} sinRelleno>
          {proximos.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-500">No tienes citas esta semana.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {proximos.map((e) => (
                <li key={e.id} className="flex items-center justify-between px-4 py-2.5">
                  <Link href={`/${app}/o/eventos/${e.id}`} className="text-sm text-marca-700 hover:underline">
                    {e.asunto}
                  </Link>
                  <span className="text-xs text-slate-500">{formatoFechaHora(e.inicio)}</span>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
        <Tarjeta titulo="Oportunidades abiertas más grandes" icono={<IconoObjeto icono="Crown" tamano="sm" />} sinRelleno>
          {mejores.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-500">No hay oportunidades abiertas.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {mejores.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <Link href={`/ventas/o/oportunidades/${o.id}`} className="truncate text-sm text-marca-700 hover:underline">
                    {o.nombre}
                  </Link>
                  <span className="shrink-0 text-sm font-medium text-slate-700">{formatoMoneda(o.importe, config.moneda)}</span>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      </div>
    </div>
  );
}
