"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput, Etiqueta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Modal } from "@/ui/modal";
import { enlaceRegistro } from "../../apps";
import { crearLeadRapido, type LeadRapido as Respuesta } from "../../servidor/seguimiento";
import { useCalificar } from "../calificar/contexto";
import { AvisoError, CamposLead, type PersonaNueva } from "./piezas";

/** Un lead con lo mínimo: nombre y teléfono. Si ya está, lo dice y lleva a él en vez de repetirlo. */
export function LeadRapido({ deEmpresas, alCerrar }: { deEmpresas: boolean; alCerrar: () => void }) {
  const { nuevaCita } = useCalificar();
  const id = useId();
  const [persona, setPersona] = useState<PersonaNueva>({ nombre: "", telefono: "", empresa: "" });
  const [interes, setInteres] = useState("");
  const [guardando, setGuardando] = useState<"lead" | "cita" | null>(null);
  const [error, setError] = useState<Extract<Respuesta, { ok: false }> | null>(null);

  const guardar = async (luego: "lead" | "cita") => {
    if (guardando) return;
    setGuardando(luego);
    setError(null);
    const r = await crearLeadRapido({ ...persona, interes }).catch((): Respuesta => ({ ok: false, mensaje: "No hay conexión. Inténtalo de nuevo." }));
    setGuardando(null);
    if (!r.ok) return setError(r);
    alCerrar();
    const lead = { id: r.id, nombre: r.nombre };
    if (luego === "cita") return nuevaCita({ lead });
    avisar(`${r.nombre} ya está en tus leads.`, "exito", { accion: [{ texto: "Agendar cita", alClic: () => nuevaCita({ lead }) }, { texto: "Abrir", href: enlaceRegistro("candidatos", r.id) }], duracion: 8000 });
  };

  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo="Nuevo lead"
      ancho="cita"
      pie={
        <>
          <Link href="/ventas/o/candidatos?nuevo=completo" onClick={alCerrar} className="mr-auto self-center text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline">
            Formulario completo
          </Link>
          <Boton icono="CalendarPlus" disabled={!persona.nombre.trim()} cargando={guardando === "cita"} onClick={() => void guardar("cita")}>
            Crear y agendar
          </Boton>
          <Boton type="submit" form={id} variante="primario" disabled={!persona.nombre.trim()} cargando={guardando === "lead"}>
            Crear lead
          </Boton>
        </>
      }
    >
      <form
        id={id}
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void guardar("lead");
        }}
      >
        <CamposLead valor={persona} alCambiar={(c) => setPersona({ ...persona, ...c })} deEmpresas={deEmpresas} error={error} />
        <div>
          <Etiqueta htmlFor={`${id}-i`}>{deEmpresas ? "Qué necesita (opcional)" : "Qué busca (opcional)"}</Etiqueta>
          <input id={`${id}-i`} value={interes} onChange={(e) => setInteres(e.target.value)} maxLength={200} autoComplete="off" placeholder={deEmpresas ? undefined : "Apartamento de 2 habitaciones"} className={claseInput} />
        </div>
        {error ? (
          <AvisoError>
            <span className="min-w-0 flex-1 basis-52">{error.mensaje}</span>
            {error.existe ? (
              <Link href={enlaceRegistro("candidatos", error.existe.id)} onClick={alCerrar} className="font-semibold underline">
                Abrirlo
              </Link>
            ) : null}
          </AvisoError>
        ) : null}
      </form>
    </Modal>
  );
}
