"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Una raya fina arriba que avanza apenas se hace clic en un enlace interno y se completa cuando llega la página nueva
 * (como Linear, ClickUp o Dapta). Da respuesta inmediata al cambiar de pestaña, aunque el servidor tarde un poco.
 * No cambia nada de la navegación: solo escucha los clics y la ruta.
 */
export function BarraProgreso() {
  const ruta = usePathname();
  const parametros = useSearchParams();
  const clave = `${ruta}?${parametros.toString()}`;
  const [estado, setEstado] = useState<"quieta" | "avanza" | "completa">("quieta");
  const anterior = useRef(clave);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  // La página nueva llegó: completar la barra y esconderla.
  useEffect(() => {
    if (anterior.current === clave) return;
    anterior.current = clave;
    setEstado("completa");
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setEstado("quieta"), 320);
  }, [clave]);

  // Un clic normal en un enlace interno que cambia de página: empezar.
  useEffect(() => {
    const alHacerClic = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (temporizador.current) clearTimeout(temporizador.current);
      setEstado("avanza");
    };
    document.addEventListener("click", alHacerClic);
    return () => document.removeEventListener("click", alHacerClic);
  }, []);

  if (estado === "quieta") return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[90] h-0.5">
      <div className={estado === "avanza" ? "barra-progreso-avanza h-full bg-marca-500" : "h-full w-full bg-marca-500 transition-opacity duration-300 opacity-0"} />
    </div>
  );
}
