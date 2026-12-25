"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { avisar } from "@/ui/avisos";
import type { Decision } from "../../calificacion";
import { proximaHoraDeCita } from "../../fechas";
import { calificarLead, deshacerCalificacion, type ExtraDecision, type ResultadoCalificar } from "../../servidor/calificar";
import { FormularioRegistro } from "../formulario-registro";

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
  /** Abre el formulario de cita con el lead ya puesto, esté donde esté la persona. */
  agendar: (lead: LeadBreve, alCerrar?: () => void) => void;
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

export function ProveedorCalificar({ deEmpresas, puede, children }: { deEmpresas: boolean; puede: boolean; children: ReactNode }) {
  const [cita, setCita] = useState<{ lead: LeadBreve; alCerrar?: () => void; inicio: Date } | null>(null);

  const agendar = useCallback((lead: LeadBreve, alCerrar?: () => void) => setCita({ lead, alCerrar, inicio: proximaHoraDeCita(new Date()) }), []);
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
  const valor = useMemo(() => ({ deEmpresas, puede, calificar, agendar }), [deEmpresas, puede, calificar, agendar]);

  return (
    <Ctx.Provider value={valor}>
      {children}
      {cita ? (
        <FormularioRegistro
          objeto="eventos"
          titulo="Agendar cita"
          textoGuardar="Agendar"
          abierto
          irAlRegistro={false}
          valoresIniciales={{
            quienObjeto: "candidatos",
            quienId: cita.lead.id,
            __nombres: { quien: cita.lead.nombre },
            asunto: `Cita con ${cita.lead.nombre}`,
            inicio: cita.inicio,
            fin: new Date(cita.inicio.getTime() + 3_600_000),
          }}
          alCerrar={() => {
            cita.alCerrar?.();
            setCita(null);
          }}
        />
      ) : null}
    </Ctx.Provider>
  );
}
