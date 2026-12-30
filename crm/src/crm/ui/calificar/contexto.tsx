"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { avisar } from "@/ui/avisos";
import type { Decision } from "../../calificacion";
import { calificarLead, deshacerCalificacion, type ExtraDecision, type ResultadoCalificar } from "../../servidor/calificar";
import { CitaRapida, type PedidoCita } from "../crear/cita-rapida";
import { LeadRapido } from "../crear/lead-rapido";
import { TareaRapida } from "../crear/tarea-rapida";

export interface LeadBreve {
  id: string;
  nombre: string;
}

interface Contexto {
  /** Los leads son empresas (perfil Machea): cambian los motivos. */
  deEmpresas: boolean;
  /** Quien solo consulta no ve ningún botón de calificar. */
  puede: boolean;
  /** Guarda la decisión y lo cuenta con un aviso que permite deshacer y, si calificó, agendar de una vez. */
  calificar: (lead: LeadBreve, decision: Decision, extra?: ExtraDecision) => Promise<ResultadoCalificar>;
  /** Abre la cita rápida con el lead ya puesto, esté donde esté la persona. */
  agendar: (lead: LeadBreve, alCerrar?: () => void) => void;
  /** La cita rápida desde cero, a una hora concreta o para cambiarle la hora a una que ya existe. */
  nuevaCita: (pedido?: PedidoCita) => void;
  nuevoLead: () => void;
  nuevaTarea: (lead?: LeadBreve, alCerrar?: () => void) => void;
}

const Ctx = createContext<Contexto | null>(null);

export function useCalificar(): Contexto {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCalificar va dentro de ProveedorCalificar.");
  return c;
}

const TITULO: Record<Decision, (n: string) => string> = {
  si: (n) => `¡${n} calificó!`,
  no: (n) => `${n} no califica`,
  seguimiento: (n) => `${n} queda para más adelante`,
  no_contesto: (n) => `${n} no contestó: te lo recordamos mañana`,
};

type Abierto = { que: "cita"; pedido: PedidoCita } | { que: "lead" } | { que: "tarea"; lead?: LeadBreve; alCerrar?: () => void };

/** Lo que se crea o se decide desde cualquier pantalla: calificar, una cita, un lead o una tarea. Siempre la misma ventana. */
export function ProveedorCalificar({ deEmpresas, puede, reparte = false, children }: { deEmpresas: boolean; puede: boolean; reparte?: boolean; children: ReactNode }) {
  const [abierto, setAbierto] = useState<Abierto | null>(null);

  const nuevaCita = useCallback((pedido: PedidoCita = {}) => setAbierto({ que: "cita", pedido }), []);
  const nuevoLead = useCallback(() => setAbierto({ que: "lead" }), []);
  const nuevaTarea = useCallback((lead?: LeadBreve, alCerrar?: () => void) => setAbierto({ que: "tarea", lead, alCerrar }), []);
  const agendar = useCallback((lead: LeadBreve, alCerrar?: () => void) => nuevaCita({ lead, alCerrar }), [nuevaCita]);
  const calificar = useCallback(
    async (lead: LeadBreve, decision: Decision, extra?: ExtraDecision) => {
      const r = await calificarLead(lead.id, decision, extra).catch((): ResultadoCalificar => ({ ok: false, mensaje: "No hay conexión. Inténtalo de nuevo." }));
      if (!r.ok || !r.deshacer) {
        avisar(r.mensaje ?? "No se pudo guardar.", "error");
        return r;
      }
      const d = r.deshacer;
      const deshacer = {
        texto: "Deshacer",
        alClic: () => void deshacerCalificacion(d).then((x) => avisar(x.mensaje ?? "", x.ok ? "info" : "error")),
      };
      avisar(TITULO[decision](lead.nombre), decision === "si" ? "califico" : "info", {
        accion: decision === "si" ? [{ texto: "Agendar cita", alClic: () => agendar(lead) }, deshacer] : deshacer,
        duracion: decision === "si" ? 10_000 : 7000,
      });
      return r;
    },
    [agendar],
  );
  const valor = useMemo(() => ({ deEmpresas, puede, calificar, agendar, nuevaCita, nuevoLead, nuevaTarea }), [deEmpresas, puede, calificar, agendar, nuevaCita, nuevoLead, nuevaTarea]);

  return (
    <Ctx.Provider value={valor}>
      {children}
      {abierto?.que === "cita" ? (
        <CitaRapida
          pedido={abierto.pedido}
          deEmpresas={deEmpresas}
          reparte={reparte}
          alCerrar={() => {
            abierto.pedido.alCerrar?.();
            setAbierto(null);
          }}
        />
      ) : abierto?.que === "lead" ? (
        <LeadRapido deEmpresas={deEmpresas} alCerrar={() => setAbierto(null)} />
      ) : abierto?.que === "tarea" ? (
        <TareaRapida
          lead={abierto.lead}
          deEmpresas={deEmpresas}
          alCerrar={() => {
            abierto.alCerrar?.();
            setAbierto(null);
          }}
        />
      ) : null}
    </Ctx.Provider>
  );
}
