import type { Usuario } from "@/auth/sesion";
import { desdeHoraLocal, diaSemana, esFechaValida, fechaLocal, sumarDias } from "../fechas";
import { citaOculta, leadsDeCitas } from "../servidor/citas-de-leads";
import { eventosEntre } from "../servidor/consultas";
import { CalendarioCliente, type EventoCalendario } from "./calendario-cliente";

type Vista = "agenda" | "dia" | "semana" | "mes";

export async function PaginaCalendario({
  usuario,
  app,
  parametros,
}: {
  usuario: Usuario;
  app: string;
  parametros: Record<string, string | string[] | undefined>;
}) {
  const vista: Vista = parametros.vista === "dia" || parametros.vista === "mes" || parametros.vista === "agenda" ? parametros.vista : "semana";
  const hoy = fechaLocal();
  const fecha = typeof parametros.fecha === "string" && esFechaValida(parametros.fecha) ? parametros.fecha : hoy;
  const todos = parametros.todos === "1";

  // Todas las fechas son AAAA-MM-DD en la zona del negocio.
  let desde: string;
  let dias: number;
  let anterior: string;
  let siguiente: string;
  if (vista === "agenda") {
    // Lista de las próximas dos semanas desde la fecha elegida.
    desde = fecha;
    dias = 14;
    anterior = sumarDias(fecha, -14);
    siguiente = sumarDias(fecha, 14);
  } else if (vista === "dia") {
    desde = fecha;
    dias = 1;
    anterior = sumarDias(fecha, -1);
    siguiente = sumarDias(fecha, 1);
  } else if (vista === "semana") {
    desde = sumarDias(fecha, -diaSemana(fecha));
    dias = 7;
    anterior = sumarDias(fecha, -7);
    siguiente = sumarDias(fecha, 7);
  } else {
    const primero = `${fecha.slice(0, 7)}-01`;
    desde = sumarDias(primero, -diaSemana(primero));
    dias = 42;
    anterior = `${sumarDias(primero, -1).slice(0, 7)}-01`;
    siguiente = `${sumarDias(primero, 32).slice(0, 7)}-01`;
  }
  const inicio = desdeHoraLocal(`${desde}T00:00`)!;
  const fin = desdeHoraLocal(`${sumarDias(desde, dias)}T00:00`)!;

  const filas = await eventosEntre(inicio, fin, usuario.id, !todos);
  // De qué lead es cada cita. Una privada de otra persona sale como «Ocupado», y de ella tampoco se dice el lead.
  const leads = await leadsDeCitas(filas.filter((e) => !citaOculta(e, usuario.id)));
  const eventos: EventoCalendario[] = filas.map((e) => {
    const lead = leads.get(e.id);
    return {
      id: e.id,
      asunto: e.asunto,
      inicio: e.inicio.toISOString(),
      fin: e.fin.toISOString(),
      todoElDia: e.todoElDia,
      ubicacion: e.ubicacion,
      privado: citaOculta(e, usuario.id),
      lead: lead ? { nombre: lead.nombre, href: lead.href } : null,
    };
  });

  return (
    <CalendarioCliente
      app={app}
      vista={vista}
      fecha={fecha}
      desde={desde}
      dias={dias}
      anterior={anterior}
      siguiente={siguiente}
      hoy={hoy}
      todos={todos}
      eventos={eventos}
    />
  );
}
