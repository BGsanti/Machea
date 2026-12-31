"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { guardarAutomatizaciones, probarAutomatizaciones } from "../acciones";
import { DIAS_SIN_CONTACTO, INTENTOS_CAMILA, MAX_DIAS_REFERIDOS, MAX_POR_DIA, type Automatizaciones } from "../ajustes";

const numero = `${claseInput} !inline-block !w-20 !py-1`;

function Opcion({ nombre, titulo, texto, activo, cambiar, children }: { nombre: string; titulo: string; texto: string; activo: boolean; cambiar: (v: boolean) => void; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" name={nombre} checked={activo} onChange={(e) => cambiar(e.target.checked)} className="mt-0.5 size-4 accent-marca-600" />
        <span>
          <span className="block text-sm font-medium text-slate-800">{titulo}</span>
          <span className="block text-sm text-slate-500">{texto}</span>
        </span>
      </label>
      {/* Se esconde sin quitarlo del formulario: apagar y guardar no borra los números elegidos. */}
      <div className={activo ? "mt-3 space-y-2 pl-7 text-sm text-slate-700" : "hidden"}>{children}</div>
    </div>
  );
}

/** La tarjeta «Automatizaciones» de Configuración: lo que el CRM hace solo. */
export function TarjetaAutomatizaciones({ ajustes, programado, textoAutorizo, puedeCamila }: { ajustes: Automatizaciones; programado: boolean; textoAutorizo: string; puedeCamila: boolean }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [referidos, setReferidos] = useState(ajustes.referidos.activo);
  const [reactivar, setReactivar] = useState(ajustes.reactivar.activo);
  const [resumen, setResumen] = useState(ajustes.resumen.activo);
  const [camila, setCamila] = useState(ajustes.reactivar.camila === true);
  const [whatsapp, setWhatsapp] = useState(Boolean(ajustes.reactivar.whatsapp));
  // Hay que declarar la autorización al encender la reactivación y, otra vez, al encender llamadas o WhatsApp automáticos.
  const faltaAutorizar = !ajustes.reactivar.activo || (camila && !ajustes.reactivar.camila) || (camila && whatsapp && !ajustes.reactivar.whatsapp);
  const correr = (accion: () => Promise<{ ok: boolean; mensaje?: string }>) =>
    iniciar(async () => {
      const r = await accion();
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
      router.refresh();
    });

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const datos = new FormData(e.currentTarget);
        correr(() => guardarAutomatizaciones(datos));
      }}
    >
      <Opcion nombre="referidos" titulo="Pedir referidos" texto="Al ganar una venta, queda una tarea para pedirle referidos a quien compró, con el mensaje y su enlace listos." activo={referidos} cambiar={setReferidos}>
        <label className="block">
          Crear la tarea para{" "}
          <input type="number" name="referidosDias" min={1} max={MAX_DIAS_REFERIDOS} defaultValue={ajustes.referidos.dias} className={numero} /> días después de la venta.
        </label>
      </Opcion>

      <Opcion nombre="resumen" titulo="Resumen del día" texto="Cada mañana hábil, desde las 7: a cada asesor lo suyo y al dueño y gerentes lo del equipo (sin contactar, citas, tareas y documentos pendientes)." activo={resumen} cambiar={setResumen}>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="resumenCorreo" defaultChecked={ajustes.resumen.correo} className="size-4 accent-marca-600" />
          Enviarlo también por correo
        </label>
      </Opcion>

      <Opcion nombre="reactivar" titulo="Reactivar leads fríos" texto={camila ? "Cada día hábil, Camila llama sola a los leads olvidados, en horario legal." : "Cada día hábil, los leads olvidados vuelven como tareas de llamada para tu equipo. Nadie llama solo."} activo={reactivar} cambiar={setReactivar}>
        <label className="block">
          Los que nadie toca hace{" "}
          <select name="reactivarDias" defaultValue={ajustes.reactivar.dias} className={`${claseInput} !inline-block !w-auto !py-1`}>
            {DIAS_SIN_CONTACTO.map((d) => (
              <option key={d} value={d}>
                {d === 365 ? "más de un año" : `${d} días`}
              </option>
            ))}
          </select>
          , hasta <input type="number" name="reactivarPorDia" min={1} max={MAX_POR_DIA} defaultValue={ajustes.reactivar.porDia} className={numero} /> por día.
        </label>
        {puedeCamila ? (
          <label className="flex items-start gap-2">
            <input type="checkbox" name="reactivarCamila" checked={camila} onChange={(e) => setCamila(e.target.checked)} className="mt-0.5 size-4 accent-marca-600" />
            <span>
              Que <strong>Camila</strong> los llame sola, en vez de dejar tareas al equipo
            </span>
          </label>
        ) : null}
        {puedeCamila && camila ? (
          <div className="space-y-2 pl-6">
            <label className="flex items-start gap-2">
              <input type="checkbox" name="reactivarWhatsapp" checked={whatsapp} onChange={(e) => setWhatsapp(e.target.checked)} className="mt-0.5 size-4 accent-marca-600" />
              <span>Si no contesta, escribirle por WhatsApp</span>
            </label>
            <label className={whatsapp ? "block" : "hidden"}>
              Enviarlo{" "}
              <select name="reactivarWhatsappIntento" defaultValue={ajustes.reactivar.whatsapp ?? INTENTOS_CAMILA} className={`${claseInput} !inline-block !w-auto !py-1`}>
                {Array.from({ length: INTENTOS_CAMILA }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n === INTENTOS_CAMILA ? "después del último intento" : `después del intento ${n}`}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}
        {puedeCamila && camila ? <p className="text-xs text-amber-700">«Probar ahora» también los pasa a la cola de Camila: las llamadas son reales.</p> : null}
        {!faltaAutorizar ? (
          <p className="text-xs text-slate-500">Autorización confirmada el {ajustes.reactivar.autorizadoEn}.</p>
        ) : (
          <label className="flex items-start gap-2">
            <input type="checkbox" name="autoriza" className="mt-0.5 size-4 accent-marca-600" />
            <span>
              {textoAutorizo}
              {camila ? (whatsapp ? " También autorizaron que un asistente virtual las llame y les escriba por WhatsApp." : " También autorizaron que las llame un asistente virtual.") : ""}
            </span>
          </label>
        )}
      </Opcion>

      {!programado ? <p className="text-sm text-amber-700">Falta programar el servidor para que esto corra solo cada mañana. Mientras tanto, usa «Probar ahora».</p> : null}

      <div className="flex flex-wrap gap-2">
        <Boton type="submit" variante="primario" tamano="sm" cargando={pendiente}>
          Guardar
        </Boton>
        <Boton tamano="sm" icono="Play" disabled={pendiente} onClick={() => correr(probarAutomatizaciones)}>
          Probar ahora
        </Boton>
      </div>
    </form>
  );
}
