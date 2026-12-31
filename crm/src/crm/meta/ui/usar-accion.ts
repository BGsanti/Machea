"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { EstadoAccion } from "@/crm/servidor/acciones";
import { avisar } from "@/ui/avisos";

export function useAccion() {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const correr = (accion: () => Promise<EstadoAccion>, despues?: () => void) =>
    iniciar(async () => {
      const r = await accion();
      avisar(r.mensaje ?? (r.ok ? "Listo." : "No se pudo."), r.ok ? "exito" : "error");
      if (r.ok) despues?.();
      router.refresh();
    });
  return { pendiente, correr };
}
