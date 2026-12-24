// Cómo se dibuja un día de la agenda: sin nada del navegador, para poder probarlo.

export interface Franja {
  id: string;
  /** Minutos desde la medianoche de ese día. */
  inicio: number;
  fin: number;
}

/**
 * Reparte las citas que se cruzan en columnas, una al lado de otra: apiladas, la de arriba tapaba a las demás y no se
 * podían abrir. Devuelve, por id, su columna y cuántas columnas tiene su grupo.
 */
export function repartirCarriles(franjas: Franja[]): Map<string, { carril: number; de: number }> {
  const r = new Map<string, { carril: number; de: number }>();
  let grupo: string[] = [];
  let libres: number[] = []; // cuándo se desocupa cada columna del grupo
  let finGrupo = -1;
  const cerrar = () => {
    for (const id of grupo) r.get(id)!.de = libres.length;
    grupo = [];
    libres = [];
  };
  for (const f of [...franjas].sort((a, b) => a.inicio - b.inicio || b.fin - a.fin)) {
    if (f.inicio >= finGrupo) cerrar();
    let carril = libres.findIndex((t) => t <= f.inicio);
    if (carril < 0) carril = libres.length;
    libres[carril] = f.fin;
    finGrupo = Math.max(grupo.length ? finGrupo : -1, f.fin);
    r.set(f.id, { carril, de: 1 });
    grupo.push(f.id);
  }
  cerrar();
  return r;
}

/** Las horas que muestra la cuadrícula: la jornada, estirada si hay una cita antes o después. */
export function rangoDeHoras(franjas: Pick<Franja, "inicio" | "fin">[], jornada: [number, number]): [number, number] {
  return [
    Math.max(0, Math.min(jornada[0], ...franjas.map((f) => Math.floor(f.inicio / 60)))),
    Math.min(24, Math.max(jornada[1], ...franjas.map((f) => Math.ceil(f.fin / 60)))),
  ];
}
