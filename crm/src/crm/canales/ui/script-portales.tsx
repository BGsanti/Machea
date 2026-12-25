"use client";

import { useEffect, useState } from "react";
import { Copiable } from "@/crm/catalogo/ui/conectar-formulario";

/** El script de Google que reenvía los correos de los portales. Lleva la clave de la empresa: solo lo ve el dueño. */
export function ScriptPortales({ ruta, plantilla }: { ruta: string; plantilla: string }) {
  const [origen, setOrigen] = useState("");
  useEffect(() => setOrigen(window.location.origin), []);
  return (
    <div className="space-y-3 text-sm text-slate-600">
      <p>Metrocuadrado, Fincaraíz y los demás te avisan por correo. Si ese correo es de Gmail, este script los pasa a tu CRM cada 5 minutos:</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Entra a script.google.com con la cuenta que recibe los avisos y crea un proyecto.</li>
        <li>Pega el script, elige «instalar» arriba y dale Ejecutar. Google te pide permiso para leer ese correo.</li>
      </ol>
      <details>
        <summary className="cursor-pointer font-medium text-marca-700">Ver el script</summary>
        <p className="my-2 text-xs text-slate-500">Lleva la clave de tu empresa: no lo compartas.</p>
        <Copiable texto={plantilla.replace("__URL__", `${origen}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${ruta}`)} etiqueta="Script" />
      </details>
      <p className="text-xs text-slate-500">¿No usas Gmail? Abre el correo, cópialo y usa «Pegar un aviso».</p>
    </div>
  );
}
