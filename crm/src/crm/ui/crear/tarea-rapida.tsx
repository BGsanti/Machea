"use client";

import { useState } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Modal } from "@/ui/modal";
import { fechaLocal, hoyMas } from "../../fechas";
import { diaEnPalabras } from "../../seguimiento";
import { crearTareaRapida } from "../../servidor/especiales";
import { programarSeguimiento } from "../../servidor/seguimiento";
import { AvisoError, ElegirDia, ElegirPersona, Grupo, type Seleccion } from "./piezas";

/** Un recordatorio: qué hay que hacer, para cuándo y, si es de un lead, con quién. */
export function TareaRapida({ lead, deEmpresas, alCerrar }: { lead?: { id: string; nombre: string }; deEmpresas: boolean; alCerrar: () => void }) {
  const [que, setQue] = useState(lead ? "Volver a llamar" : "");
  const [conLead, setConLead] = useState(Boolean(lead));
  const [quien, setQuien] = useState<Seleccion | null>(lead ? { tipo: "lead", ...lead } : null);
  const [dia, setDia] = useState(() => (lead ? hoyMas(1) : fechaLocal()));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const elegido = conLead && quien && quien.tipo !== "nuevo" ? quien : null;

  const guardar = async () => {
    if (!que.trim() || (conLead && !elegido)) return;
    setGuardando(true);
    setError(null);
    const r = await (elegido ? programarSeguimiento(elegido.id, dia, que) : crearTareaRapida(que, dia)).catch(() => ({ ok: false, mensaje: "No hay conexión. Inténtalo de nuevo." }));
    setGuardando(false);
    if (!r.ok) return setError(r.mensaje ?? "No se pudo crear.");
    avisar(`Te lo recordamos: ${diaEnPalabras(dia, fechaLocal()).toLowerCase()}.`);
    alCerrar();
  };

  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo="Nueva tarea"
      ancho="cita"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton variante="primario" disabled={!que.trim() || (conLead && !elegido)} cargando={guardando} onClick={() => void guardar()}>
            Crear tarea
          </Boton>
        </>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
      >
        <Grupo titulo="Qué hay que hacer">
          <input autoFocus value={que} onChange={(e) => setQue(e.target.value)} maxLength={200} placeholder="Enviar la cotización" aria-label="Qué hay que hacer" className={claseInput} />
        </Grupo>
        <Grupo titulo="Para cuándo">
          <ElegirDia dia={dia} alElegir={setDia} />
        </Grupo>
        {conLead ? (
          <Grupo titulo="De qué lead">
            <ElegirPersona elegida={quien} alElegir={setQuien} deEmpresas={deEmpresas} soloLeads />
          </Grupo>
        ) : (
          <button type="button" onClick={() => setConLead(true)} className="text-sm font-medium text-slate-600 hover:text-slate-900 hover:underline">
            Es de un lead
          </button>
        )}
        {error ? <AvisoError>{error}</AvisoError> : null}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
