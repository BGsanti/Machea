"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput, Etiqueta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { Modal } from "@/ui/modal";
import { enlaceRegistro } from "../../apps";
import { iniciales } from "../../formato";
import { buscarOpciones, cambiarPropietario } from "../../servidor/acciones";
import { agregarACampana, enviarCorreoLista } from "../../servidor/especiales";
import type { OpcionBusqueda } from "../../servidor/repositorio";
import { BusquedaRegistro } from "../busqueda-registro";

interface PropsMasiva {
  objeto: string;
  ids: string[];
  alCerrar: () => void;
  alTerminar: () => void;
}

export function ModalCambiarPropietario({ objeto, ids, alCerrar, alTerminar }: PropsMasiva) {
  const [usuario, setUsuario] = useState("");
  const [pendiente, iniciar] = useTransition();
  const esLead = objeto === "candidatos";
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={esLead ? "Cambiar asesor" : "Cambiar propietario"}
      ancho="sm"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton
            variante="primario"
            cargando={pendiente}
            disabled={!usuario}
            onClick={() =>
              iniciar(async () => {
                const r = await cambiarPropietario(objeto, ids, usuario);
                avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
                if (r.ok) {
                  alTerminar();
                  alCerrar();
                }
              })
            }
          >
            Cambiar
          </Boton>
        </>
      }
    >
      <p id="quien-atiende" className="mb-3 text-sm font-medium text-slate-700">
        ¿Quién va a atender {ids.length === 1 ? (esLead ? "este lead" : "este registro") : `estos ${ids.length} ${esLead ? "leads" : "registros"}`}?
      </p>
      <ElegirPersona valor={usuario} alElegir={setUsuario} />
    </Modal>
  );
}

/** Las personas del equipo a la vista, para tocar una: con pocas, buscar por nombre era un paso de más. */
function ElegirPersona({ valor, alElegir }: { valor: string; alElegir: (id: string) => void }) {
  const [personas, setPersonas] = useState<OpcionBusqueda[] | null>(null);
  const [texto, setTexto] = useState("");
  useEffect(() => {
    let vigente = true;
    const t = setTimeout(
      () =>
        buscarOpciones("usuarios", texto)
          .then((r) => vigente && setPersonas(r))
          .catch(() => vigente && setPersonas([])),
      texto ? 200 : 0,
    );
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [texto]);
  return (
    <>
      {texto || (personas?.length ?? 0) > 6 ? (
        <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Busca por nombre" aria-label="Busca por nombre" className={`${claseInput} mb-2`} />
      ) : null}
      {personas === null ? <p className="py-3 text-sm text-slate-500">Cargando el equipo…</p> : null}
      {personas?.length === 0 ? <p className="py-3 text-sm text-slate-500">No hay nadie con ese nombre.</p> : null}
      <div role="radiogroup" aria-labelledby="quien-atiende" className="desplazable max-h-72 space-y-1.5 overflow-y-auto">
        {personas?.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={valor === p.id}
            onClick={() => alElegir(p.id)}
            className={clsx(
              "flex w-full items-center gap-3 rounded-[10px] border px-3 py-2 text-left text-sm transition-colors",
              valor === p.id ? "border-marca-500 bg-marca-50 font-semibold text-slate-800" : "border-slate-200 text-slate-700 hover:bg-slate-50",
            )}
          >
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{iniciales(p.nombre)}</span>
            <span className="min-w-0 flex-1 truncate">{p.nombre}</span>
            {valor === p.id ? <Icono nombre="Check" className="size-4 text-marca-700" /> : null}
          </button>
        ))}
      </div>
    </>
  );
}

export function ModalAgregarCampana({ objeto, ids, alCerrar, alTerminar }: PropsMasiva) {
  const [campana, setCampana] = useState("");
  const [pendiente, iniciar] = useTransition();
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo="Agregar a campaña"
      ancho="sm"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton
            variante="primario"
            cargando={pendiente}
            disabled={!campana}
            onClick={() =>
              iniciar(async () => {
                const r = await agregarACampana(objeto, ids, campana);
                avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
                if (r.ok) {
                  alTerminar();
                  alCerrar();
                }
              })
            }
          >
            Agregar
          </Boton>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">
        Se agregarán {ids.length} registro{ids.length === 1 ? "" : "s"} como miembros. Los que ya estén en la campaña se omiten.
      </p>
      <Etiqueta>Campaña</Etiqueta>
      <BusquedaRegistro nombre="campana" objeto="campanas" alSeleccionar={(o) => setCampana(o?.id ?? "")} />
      <p className="mt-2 text-xs text-slate-500">¿No ves la campaña? Activa las herramientas en Marketing para crear campañas.</p>
    </Modal>
  );
}

const camposCombinacion = ["{{Nombre}}", "{{Apellidos}}", "{{Compañía}}", "{{Cargo}}"];

export function ModalCorreoLista({ objeto, ids, alCerrar, alTerminar }: PropsMasiva) {
  const router = useRouter();
  const [destino, setDestino] = useState(objeto === "candidatos" ? "candidatos" : "contactos");
  const [extra, setExtra] = useState<{ id: string; nombre: string }[]>([]);
  const [clave, setClave] = useState(0);
  const [asunto, setAsunto] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  const [pendiente, iniciar] = useTransition();
  const seleccionPrevia = ids.length > 0;
  const destinatarios = seleccionPrevia ? ids : extra.map((e) => e.id);

  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo="Enviar correo electrónico de lista"
      ancho="lg"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton
            variante="primario"
            icono="Mail"
            cargando={pendiente}
            disabled={destinatarios.length === 0 || !asunto.trim() || !cuerpo.trim()}
            onClick={() =>
              iniciar(async () => {
                const r = await enviarCorreoLista(destino, destinatarios, asunto, cuerpo);
                avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
                if (r.ok) {
                  alTerminar();
                  alCerrar();
                  if (r.id) router.push(enlaceRegistro("correos-lista", r.id, "marketing"));
                }
              })
            }
          >
            Enviar
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
          <Icono nombre="Info" className="mt-0.5 size-4 shrink-0" />
          <span>
            El correo queda registrado en el CRM y en la actividad de cada destinatario. Para entregarlo de verdad hay que conectar un servidor de
            correo (SMTP): todavía no está configurado.
          </span>
        </div>
        {seleccionPrevia ? (
          <p className="text-sm text-slate-700">
            Para: <strong>{ids.length}</strong> {destino} seleccionado{ids.length === 1 ? "" : "s"} en la lista.
          </p>
        ) : (
          <div>
            <Etiqueta>Destinatarios</Etiqueta>
            <div className="flex gap-2">
              <select
                value={destino}
                onChange={(e) => {
                  setDestino(e.target.value);
                  setExtra([]);
                }}
                className={`${claseInput} w-40`}
                aria-label="Tipo de destinatario"
              >
                <option value="contactos">Contactos</option>
                <option value="candidatos">Leads</option>
              </select>
              <div className="flex-1">
                <BusquedaRegistro
                  key={`${destino}-${clave}`}
                  nombre="destinatario"
                  objeto={destino}
                  placeholder="Buscar y agregar destinatarios..."
                  alSeleccionar={(o) => {
                    if (o && !extra.some((e) => e.id === o.id)) setExtra([...extra, { id: o.id, nombre: o.nombre }]);
                    setClave((k) => k + 1);
                  }}
                />
              </div>
            </div>
            {extra.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {extra.map((e) => (
                  <span key={e.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs">
                    {e.nombre}
                    <button type="button" onClick={() => setExtra(extra.filter((x) => x.id !== e.id))} aria-label={`Quitar ${e.nombre}`}>
                      <Icono nombre="X" className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        )}
        <div>
          <Etiqueta htmlFor="correo-asunto" requerido>
            Asunto
          </Etiqueta>
          <input id="correo-asunto" value={asunto} onChange={(e) => setAsunto(e.target.value)} className={claseInput} />
        </div>
        <div>
          <Etiqueta htmlFor="correo-cuerpo" requerido>
            Mensaje
          </Etiqueta>
          <textarea id="correo-cuerpo" rows={8} value={cuerpo} onChange={(e) => setCuerpo(e.target.value)} className={claseInput} />
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            Insertar:
            {camposCombinacion.map((c) => (
              <button key={c} type="button" onClick={() => setCuerpo(`${cuerpo}${c}`)} className="rounded border border-slate-300 px-1.5 py-0.5 hover:bg-slate-50">
                {c}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
