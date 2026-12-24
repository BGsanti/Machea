"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { Tarjeta, claseInput } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { guardarPreguntasMatch } from "../acciones";
import { PREGUNTAS_MATCH, type AjustePregunta, type AjustesMatch, type PreguntaExtra, type PreguntaMatch } from "../preguntas";

const MAX_EXTRAS = 5;
const RECORTABLE = "entorno_deseado";

/** El editor de las preguntas del formulario de match: textos y opciones; las que el modelo necesita no se quitan. */
export function EditorMatch({ inicial, guardado }: { inicial: AjustesMatch; guardado: boolean }) {
  const router = useRouter();
  const [ajustes, setAjustes] = useState<AjustesMatch>(inicial);
  const [pendiente, iniciar] = useTransition();

  const cambiar = (id: string, cambio: Partial<AjustePregunta>) =>
    setAjustes((a) => ({ ...a, ajustes: { ...a.ajustes, [id]: { ...a.ajustes[id], ...cambio } } }));
  const ponerExtras = (extras: PreguntaExtra[]) => setAjustes((a) => ({ ...a, extras }));
  const oculta = (id: string) => ajustes.ocultas.includes(id);
  const alternarOculta = (id: string) =>
    setAjustes((a) => ({ ...a, ocultas: oculta(id) ? a.ocultas.filter((x) => x !== id) : [...a.ocultas, id] }));

  const guardar = () =>
    iniciar(async () => {
      // Las opciones de las extras se escriben una por línea: se limpian las vacías antes de mandar.
      const limpio = { ...ajustes, extras: ajustes.extras.map((e) => ({ ...e, opciones: e.opciones.map((o) => o.trim()).filter(Boolean) })) };
      const r = await guardarPreguntasMatch(JSON.stringify(limpio));
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
      if (r.ok) router.refresh();
    });

  const nuevaExtra = () => {
    const usados = new Set(ajustes.extras.map((e) => e.id));
    let n = 1;
    while (usados.has(`extra_${n}`)) n += 1;
    ponerExtras([...ajustes.extras, { id: `extra_${n}`, titulo: "", ayuda: "", opciones: ["Sí", "No"] }]);
  };

  return (
    <div className="space-y-4">
      {PREGUNTAS_MATCH.map((p, i) => (
        <TarjetaPregunta key={p.id} numero={i + 1} pregunta={p} ajuste={ajustes.ajustes[p.id] ?? {}} oculta={oculta(p.id)} onCambio={(c) => cambiar(p.id, c)} onOcultar={() => alternarOculta(p.id)} />
      ))}

      <Tarjeta titulo="Preguntas extra" icono={<Icono nombre="Plus" className="size-4 text-marca-700" />}>
        <p className="mb-3 text-sm text-slate-500">Se guardan con el lead para que tu equipo las vea. No cambian el % de match.</p>
        <div className="space-y-3">
          {ajustes.extras.map((e, i) => (
            <div key={e.id} className="rounded-lg border border-slate-200 p-3">
              <div className="flex items-start gap-2">
                <div className="grid flex-1 gap-2 sm:grid-cols-2">
                  <input className={claseInput} placeholder="La pregunta, por ejemplo: ¿Ya tienes crédito aprobado?" aria-label={`Pregunta extra ${i + 1}`} maxLength={120} value={e.titulo} onChange={(x) => ponerExtras(ajustes.extras.map((y) => (y.id === e.id ? { ...y, titulo: x.target.value } : y)))} />
                  <input className={claseInput} placeholder="Ayuda (opcional)" aria-label={`Ayuda de la pregunta extra ${i + 1}`} maxLength={200} value={e.ayuda} onChange={(x) => ponerExtras(ajustes.extras.map((y) => (y.id === e.id ? { ...y, ayuda: x.target.value } : y)))} />
                  <textarea
                    className={`${claseInput} sm:col-span-2`}
                    rows={3}
                    aria-label={`Opciones de la pregunta extra ${i + 1}, una por línea`}
                    value={e.opciones.join("\n")}
                    onChange={(x) => ponerExtras(ajustes.extras.map((y) => (y.id === e.id ? { ...y, opciones: x.target.value.split("\n").slice(0, 8) } : y)))}
                  />
                  <p className="text-xs text-slate-500 sm:col-span-2">Una opción por línea, de 2 a 8.</p>
                </div>
                <Boton variante="fantasma" icono="Trash2" aria-label={`Quitar la pregunta extra ${i + 1}`} onClick={() => ponerExtras(ajustes.extras.filter((y) => y.id !== e.id))} />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3">
          <Boton variante="secundario" icono="Plus" disabled={ajustes.extras.length >= MAX_EXTRAS} onClick={nuevaExtra}>
            Agregar pregunta {ajustes.extras.length >= MAX_EXTRAS ? `(máximo ${MAX_EXTRAS})` : ""}
          </Boton>
        </div>
      </Tarjeta>

      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
        <Boton variante="primario" icono="Check" cargando={pendiente} onClick={guardar}>
          {guardado ? "Guardar preguntas" : "Guardar y crear mis enlaces"}
        </Boton>
      </div>
    </div>
  );
}

function TarjetaPregunta({
  numero,
  pregunta: p,
  ajuste,
  oculta,
  onCambio,
  onOcultar,
}: {
  numero: number;
  pregunta: PreguntaMatch;
  ajuste: AjustePregunta;
  oculta: boolean;
  onCambio: (c: Partial<AjustePregunta>) => void;
  onOcultar: () => void;
}) {
  const quitadas = ajuste.quitar ?? [];
  const alternarOpcion = (v: string) => onCambio({ quitar: quitadas.includes(v) ? quitadas.filter((x) => x !== v) : [...quitadas, v] });
  return (
    <Tarjeta
      titulo={`${numero}. ${ajuste.titulo || p.titulo}`}
      icono={<Icono nombre={p.protegida ? "Lock" : "Pencil"} className="size-4 text-marca-700" />}
    >
      <p className="mb-3 text-xs text-slate-500">
        {p.protegida ? "El match la necesita: puedes cambiar sus textos, no quitarla." : "Opcional para el match: puedes ocultarla o dejar solo las opciones que tienen tus proyectos."}
      </p>
      {!p.protegida ? (
        <label className="mb-3 flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={!oculta} onChange={onOcultar} /> Mostrar esta pregunta
        </label>
      ) : null}
      <div className={oculta ? "pointer-events-none opacity-50" : ""}>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block text-xs font-medium text-slate-600">
            Pregunta
            <input className={`${claseInput} mt-1`} maxLength={120} placeholder={p.titulo} value={ajuste.titulo ?? ""} onChange={(e) => onCambio({ titulo: e.target.value })} />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Ayuda
            <input className={`${claseInput} mt-1`} maxLength={200} placeholder={p.ayuda} value={ajuste.ayuda ?? p.ayuda} onChange={(e) => onCambio({ ayuda: e.target.value })} />
          </label>
        </div>
        {p.opciones.length ? (
          <fieldset className="mt-3">
            <legend className="mb-1 text-xs font-medium text-slate-600">Opciones {p.id === RECORTABLE ? "(desmarca las que no tienen tus proyectos)" : ""}</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {p.opciones.map((o) => (
                <div key={o.v} className="flex items-center gap-2">
                  {p.id === RECORTABLE ? (
                    <input type="checkbox" aria-label={`Mostrar ${o.label}`} checked={!quitadas.includes(o.v)} onChange={() => alternarOpcion(o.v)} />
                  ) : null}
                  <input
                    className={claseInput}
                    aria-label={`Texto de la opción ${o.label}`}
                    maxLength={60}
                    placeholder={o.label}
                    value={ajuste.etiquetas?.[o.v] ?? ""}
                    onChange={(e) => onCambio({ etiquetas: { ...ajuste.etiquetas, [o.v]: e.target.value } })}
                  />
                </div>
              ))}
            </div>
          </fieldset>
        ) : (
          <p className="mt-3 text-xs text-slate-500">{p.id === "zona" ? "Se contesta en el mapa de Bogotá." : "Se contesta con una barra."}</p>
        )}
      </div>
    </Tarjeta>
  );
}
