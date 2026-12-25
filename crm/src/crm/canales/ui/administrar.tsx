"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Copiable } from "@/crm/catalogo/ui/conectar-formulario";
import { formatoMoneda } from "@/crm/formato";
import type { EstadoAccion } from "@/crm/servidor/acciones";
import { avisar } from "@/ui/avisos";
import { claseInput, Etiqueta, Insignia } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { confirmar } from "@/ui/confirmar";
import { Icono } from "@/ui/icono";
import { FichaCanal } from "./ficha-canal";
import { Modal } from "@/ui/modal";
import { borrarCanal, borrarGasto, encenderCanal, guardarCanal, guardarGasto, guardarPegado, leerPegado } from "../acciones";
import type { AvisoLeido } from "../aviso";
import { conCodigo, parametrosDe, urlWhatsapp } from "../enlaces";
import type { GastoVisible } from "../panel";
import { CANALES_CONOCIDOS, TIPOS_CANAL, type TipoCanal } from "../tipos";

export interface CanalDelPanel {
  id: string;
  nombre: string;
  tipo: TipoCanal;
  clave: string | null;
  codigo: string;
  activo: boolean;
  whatsapp: string | null;
  mensaje: string | null;
  notas: string | null;
  leads: number;
}

const RAIZ = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

function useAccion() {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const correr = (accion: () => Promise<EstadoAccion>, despues?: () => void) =>
    iniciar(async () => {
      const r = await accion();
      avisar(r.mensaje ?? (r.ok ? "Listo." : "No se pudo."), r.ok ? "exito" : "error");
      if (!r.ok) return;
      despues?.();
      router.refresh();
    });
  return { pendiente, correr };
}

/** La dirección pública completa. En el servidor no se conoce el dominio: se completa al montar. */
function useOrigen() {
  const [origen, setOrigen] = useState("");
  useEffect(() => setOrigen(window.location.origin), []);
  return (ruta: string) => (/^https?:/.test(ruta) ? ruta : `${origen}${ruta}`);
}

function FormularioCanal({ canal, alCerrar }: { canal: CanalDelPanel | null; alCerrar: () => void }) {
  const { pendiente, correr } = useAccion();
  const [tipo, setTipo] = useState<TipoCanal>(canal?.tipo ?? "presencial");
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={canal ? `Editar «${canal.nombre}»` : "Nuevo canal"}
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton variante="primario" type="submit" form="form-canal" cargando={pendiente}>
            Guardar
          </Boton>
        </>
      }
    >
      <form id="form-canal" action={(d) => correr(() => guardarCanal(d), alCerrar)} className="space-y-4">
        {canal ? <input type="hidden" name="id" value={canal.id} /> : null}
        <div>
          <Etiqueta htmlFor="canal-nombre" requerido>
            Nombre
          </Etiqueta>
          <input id="canal-nombre" name="nombre" required maxLength={80} defaultValue={canal?.nombre} placeholder="Valla calle 80, Feria de vivienda, Asesor Carlos…" className={claseInput} />
        </div>
        <div>
          <Etiqueta htmlFor="canal-tipo">Tipo</Etiqueta>
          <select id="canal-tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoCanal)} className={claseInput}>
            {Object.entries(TIPOS_CANAL).map(([v, t]) => (
              <option key={v} value={v}>
                {t.etiqueta}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-slate-500">{TIPOS_CANAL[tipo].ayuda}</p>
        </div>
        <div>
          <Etiqueta htmlFor="canal-whatsapp">WhatsApp de este canal (opcional)</Etiqueta>
          <input id="canal-whatsapp" name="whatsapp" inputMode="tel" maxLength={30} defaultValue={canal?.whatsapp ?? ""} placeholder="312 555 1001" className={claseInput} />
          <p className="mt-1 text-xs text-slate-500">Si lo pones, el enlace corto abre WhatsApp con el código en el mensaje. Si no, abre tu catálogo.</p>
        </div>
        <div>
          <Etiqueta htmlFor="canal-mensaje">Mensaje que trae escrito</Etiqueta>
          <input id="canal-mensaje" name="mensaje" maxLength={300} defaultValue={canal?.mensaje ?? ""} placeholder="Hola, quiero más información." className={claseInput} />
        </div>
        <div>
          <Etiqueta htmlFor="canal-notas">Notas</Etiqueta>
          <textarea id="canal-notas" name="notas" rows={2} maxLength={1000} defaultValue={canal?.notas ?? ""} className={claseInput} />
        </div>
      </form>
    </Modal>
  );
}

function CopiarFila({ titulo, ayuda, valor }: { titulo: string; ayuda: string; valor: string }) {
  return (
    <div>
      <p className="text-sm font-medium text-slate-800">{titulo}</p>
      <p className="mb-1.5 text-xs text-slate-500">{ayuda}</p>
      <Copiable texto={valor} etiqueta={titulo} />
    </div>
  );
}

function EnlacesCanal({ canal, urlFormulario, alCerrar }: { canal: CanalDelPanel; urlFormulario: string | null; alCerrar: () => void }) {
  const completa = useOrigen();
  const parametros = parametrosDe(canal.clave);
  const corto = canal.whatsapp || urlFormulario;
  return (
    <Modal abierto alCerrar={alCerrar} ancho="lg" titulo={`Enlaces de «${canal.nombre}»`} pie={<Boton onClick={alCerrar}>Cerrar</Boton>}>
      <div className="space-y-5">
        {parametros ? (
          <CopiarFila
            titulo="Parámetros de URL"
            ayuda={
              canal.clave === "meta_ads"
                ? "En el anuncio: Seguimiento → Parámetros de URL. Pégalo tal cual: Meta pone solo la campaña, el conjunto y el anuncio."
                : canal.clave === "google_ads"
                  ? "En la configuración de la campaña: Opciones de URL → Sufijo de URL final."
                  : "Agrégalo al final de la URL de destino del anuncio, después de un «?»."
            }
            valor={parametros}
          />
        ) : null}
        {urlFormulario ? <CopiarFila titulo="Enlace a tu formulario" ayuda={parametros ? "Úsalo como página de destino del anuncio, junto con los parámetros de arriba." : "El lead que lo llene queda en este canal, sin preguntarle nada."} valor={completa(parametros ? urlFormulario : conCodigo(urlFormulario, canal.codigo))} /> : null}
        {!parametros && corto ? (
          <CopiarFila titulo="Enlace corto (para un QR, un volante o la biografía)" ayuda={canal.whatsapp ? "Cuenta los clics y abre WhatsApp con el código en el mensaje." : "Cuenta los clics y abre tu catálogo."} valor={completa(`${RAIZ}/r/${canal.codigo}`)} />
        ) : null}
        {canal.whatsapp ? <CopiarFila titulo="Enlace directo de WhatsApp" ayuda={`La persona escribe con «Ref. ${canal.codigo}» en el mensaje: al pegarlo en «Pegar un aviso» queda en este canal.`} valor={urlWhatsapp(canal.whatsapp, canal.mensaje, canal.codigo)} /> : null}
        {!urlFormulario ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Sube tu catálogo en Formularios para tener también el enlace a tu formulario.</p> : null}
      </div>
    </Modal>
  );
}

export function BotonNuevoCanal() {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Boton variante="primario" icono="Plus" onClick={() => setAbierto(true)}>
        Nuevo canal
      </Boton>
      {abierto ? <FormularioCanal canal={null} alCerrar={() => setAbierto(false)} /> : null}
    </>
  );
}

export function ListaCanales({ canales, urlFormulario }: { canales: CanalDelPanel[]; urlFormulario: string | null }) {
  const { pendiente, correr } = useAccion();
  const [editar, setEditar] = useState<CanalDelPanel | null>(null);
  const [enlaces, setEnlaces] = useState<CanalDelPanel | null>(null);
  const tipos = (Object.keys(TIPOS_CANAL) as TipoCanal[]).filter((t) => canales.some((c) => c.tipo === t));
  const borrar = async (c: CanalDelPanel) => {
    if (await confirmar({ titulo: `¿Borrar «${c.nombre}»?`, texto: "Su enlace deja de funcionar y se borra la inversión anotada en él.", boton: "Borrar", peligro: true })) correr(() => borrarCanal(c.id));
  };
  return (
    <div className="space-y-5">
      {tipos.map((t) => (
        <section key={t} aria-label={TIPOS_CANAL[t].etiqueta}>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
            <Icono nombre={TIPOS_CANAL[t].icono} className="size-4 text-slate-400" /> {TIPOS_CANAL[t].etiqueta}
          </h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {canales
              .filter((c) => c.tipo === t)
              .map((c) => (
                <li key={c.id} className={clsx("rounded-lg border border-slate-200 px-3 py-2.5 transition-colors", c.activo ? "bg-white hover:border-slate-300" : "bg-slate-50")}>
                  <div className="flex items-center justify-between gap-2.5">
                    <FichaCanal clave={c.clave} tipo={c.tipo} apagado={!c.activo} />
                    <p className={clsx("min-w-0 flex-1 truncate text-sm font-medium", c.activo ? "text-slate-800" : "text-slate-500")} title={c.nombre}>
                      {c.nombre}
                    </p>
                    {c.activo ? <span className="shrink-0 text-xs text-slate-500 tabular-nums">{c.leads === 1 ? "1 lead" : `${c.leads} leads`}</span> : <Insignia>Apagado</Insignia>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Boton tamano="sm" icono="Link2" onClick={() => setEnlaces(c)} disabled={!c.activo}>
                      Enlaces
                    </Boton>
                    <Boton tamano="sm" icono="Pencil" onClick={() => setEditar(c)}>
                      Editar
                    </Boton>
                    <Boton tamano="sm" disabled={pendiente} onClick={() => correr(() => encenderCanal(c.id, !c.activo))}>
                      {c.activo ? "Apagar" : "Encender"}
                    </Boton>
                    {!c.clave && c.leads === 0 ? (
                      <Boton tamano="sm" icono="Trash2" aria-label={`Borrar ${c.nombre}`} disabled={pendiente} onClick={() => borrar(c)} />
                    ) : null}
                  </div>
                </li>
              ))}
          </ul>
        </section>
      ))}
      {editar ? <FormularioCanal key={editar.id} canal={editar} alCerrar={() => setEditar(null)} /> : null}
      {enlaces ? <EnlacesCanal canal={enlaces} urlFormulario={urlFormulario} alCerrar={() => setEnlaces(null)} /> : null}
    </div>
  );
}

/** Pegar el correo de un portal o un mensaje de WhatsApp: se lee, la persona lo revisa y se guarda. */
export function PegarAviso() {
  const { pendiente, correr } = useAccion();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState<AvisoLeido | null>(null);
  const [leyendo, leer] = useTransition();
  const cerrar = () => {
    setAbierto(false);
    setTexto("");
    setAviso(null);
  };
  return (
    <>
      <Boton icono="ClipboardList" onClick={() => setAbierto(true)}>
        Pegar un aviso
      </Boton>
      <Modal
        abierto={abierto}
        alCerrar={cerrar}
        ancho="lg"
        titulo={aviso ? "Revisa y guarda" : "Pegar un aviso"}
        pie={
          aviso ? (
            <>
              <Boton onClick={() => setAviso(null)}>Volver</Boton>
              <Boton variante="primario" type="submit" form="form-aviso" cargando={pendiente}>
                Guardar lead
              </Boton>
            </>
          ) : (
            <>
              <Boton onClick={cerrar}>Cancelar</Boton>
              <Boton
                variante="primario"
                cargando={leyendo}
                disabled={!texto.trim()}
                onClick={() =>
                  leer(async () => {
                    const r = await leerPegado(texto);
                    if (r.ok) setAviso(r.aviso);
                    else avisar(r.mensaje, "error");
                  })
                }
              >
                Leer
              </Boton>
            </>
          )
        }
      >
        {aviso ? (
          <form id="form-aviso" action={(d) => correr(() => guardarPegado(d), cerrar)} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="original" value={texto.slice(0, 20_000)} />
            {(
              [
                ["nombre", "Nombre", aviso.nombre, "text"],
                ["telefono", "Celular", aviso.telefono, "tel"],
                ["correo", "Correo", aviso.correo, "email"],
                ["interes", "Le interesa", aviso.interes, "text"],
              ] as const
            ).map(([campo, etiqueta, valor, tipo]) => (
              <div key={campo}>
                <Etiqueta htmlFor={`aviso-${campo}`} requerido={campo === "telefono"}>
                  {etiqueta}
                </Etiqueta>
                <input id={`aviso-${campo}`} name={campo} type={tipo} required={campo === "telefono"} defaultValue={valor ?? ""} className={claseInput} />
              </div>
            ))}
            <div className="sm:col-span-2">
              <Etiqueta htmlFor="aviso-clave">De dónde es</Etiqueta>
              <select id="aviso-clave" name="clave" defaultValue={aviso.clave ?? ""} className={claseInput}>
                <option value="">No sé (o trae el código de un canal en el mensaje)</option>
                {CANALES_CONOCIDOS.filter((c) => c.tipo === "portal" || c.tipo === "whatsapp" || c.tipo === "redes" || c.tipo === "correo").map((c) => (
                  <option key={c.clave} value={c.clave}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <Etiqueta htmlFor="aviso-mensaje">Mensaje</Etiqueta>
              <textarea id="aviso-mensaje" name="mensaje" rows={3} maxLength={600} defaultValue={aviso.mensaje ?? ""} className={claseInput} />
            </div>
            <p className="text-xs text-slate-500 sm:col-span-2">La persona le dio sus datos al portal, no a ti: Machea no la llama sola ni manda sus datos a Meta. Confirma su autorización al escribirle.</p>
          </form>
        ) : (
          <div>
            <Etiqueta htmlFor="aviso-texto">El correo del portal o el mensaje de WhatsApp, completo</Etiqueta>
            <textarea id="aviso-texto" value={texto} onChange={(e) => setTexto(e.target.value)} rows={9} maxLength={20_000} className={claseInput} placeholder={"Nombre: Ana Ruiz\nTeléfono: 312 555 1001\nInmueble: Apartamento en Cedritos\nMensaje: Hola, me interesa…"} />
          </div>
        )}
      </Modal>
    </>
  );
}

export function Inversion({ canales, gastos, moneda, hoy }: { canales: { id: string; nombre: string }[]; gastos: GastoVisible[]; moneda: string; hoy: string }) {
  const { pendiente, correr } = useAccion();
  const [vuelta, setVuelta] = useState(0);
  return (
    <div className="space-y-4">
      <form key={vuelta} action={(d) => correr(() => guardarGasto(d), () => setVuelta((v) => v + 1))} className="grid items-end gap-3 sm:grid-cols-6">
        <div className="sm:col-span-2">
          <Etiqueta htmlFor="gasto-canal">Canal</Etiqueta>
          <select id="gasto-canal" name="canalId" required className={claseInput}>
            {canales.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <Etiqueta htmlFor="gasto-campana">Campaña (opcional, igual que en Meta)</Etiqueta>
          <input id="gasto-campana" name="campana" maxLength={200} className={claseInput} />
        </div>
        <div className="sm:col-span-2">
          <Etiqueta htmlFor="gasto-valor">Inversión en pesos</Etiqueta>
          <input id="gasto-valor" name="valor" required inputMode="numeric" placeholder="1.500.000" className={claseInput} />
        </div>
        <div className="sm:col-span-2">
          <Etiqueta htmlFor="gasto-desde">Desde</Etiqueta>
          <input id="gasto-desde" name="desde" type="date" required defaultValue={`${hoy.slice(0, 8)}01`} className={claseInput} />
        </div>
        <div className="sm:col-span-2">
          <Etiqueta htmlFor="gasto-hasta">Hasta</Etiqueta>
          <input id="gasto-hasta" name="hasta" type="date" required defaultValue={hoy} className={claseInput} />
        </div>
        <Boton type="submit" variante="primario" cargando={pendiente} className="sm:col-span-2">
          Anotar inversión
        </Boton>
      </form>
      {gastos.length ? (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {gastos.map((g) => (
            <li key={g.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium text-slate-800">{[g.canal, g.campana].filter(Boolean).join(" · ")}</span>
                <span className="text-xs text-slate-500">
                  {g.desde} a {g.hasta}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2 tabular-nums">
                {formatoMoneda(g.valor, moneda)}
                <Boton tamano="sm" icono="Trash2" aria-label="Borrar esta inversión" disabled={pendiente} onClick={() => correr(() => borrarGasto(g.id))} />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
