"use client";

import { useEffect } from "react";
import { Boton, EnlaceBoton } from "@/ui/boton";
import { PantallaAviso } from "@/ui/pantalla-aviso";

/** Una página que falla no se lleva el resto: la barra lateral sigue ahí y se puede reintentar. */
export default function ErrorCrm({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  const codigo = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : undefined;
  return (
    <PantallaAviso icono="TriangleAlert" titulo="Esta pantalla no cargó" texto="Tus datos están a salvo. Casi siempre se arregla al reintentar; si sigue, escríbenos con el código de abajo." codigo={codigo}>
      <Boton variante="primario" icono="RefreshCw" onClick={() => retry()}>
        Reintentar
      </Boton>
      <EnlaceBoton href="/inicio" icono="House">
        Ir al inicio
      </EnlaceBoton>
    </PantallaAviso>
  );
}
