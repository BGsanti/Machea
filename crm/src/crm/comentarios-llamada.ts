export interface ComentariosLlamada {
  resumen: string[];
  recomendacion: string | null;
  objecion: string | null;
  temperatura: string | null;
  sinContacto: boolean;
}

/** Parte lo que guarda la ingesta (bloques separados por una línea en blanco) en resumen, recomendación, objeción y temperatura. */
export function leerComentarios(texto: string | null): ComentariosLlamada {
  const salida: ComentariosLlamada = { resumen: [], recomendacion: null, objecion: null, temperatura: null, sinContacto: false };
  for (const bloque of (texto ?? "").split(/\n\n+/).map((b) => b.trim()).filter(Boolean)) {
    if (bloque.startsWith("Recomendación para el asesor:")) salida.recomendacion = bloque.replace("Recomendación para el asesor:", "").trim();
    else if (bloque.startsWith("Objeción principal:")) salida.objecion = bloque.replace("Objeción principal:", "").trim();
    else if (bloque.startsWith("Temperatura:")) salida.temperatura = bloque.replace("Temperatura:", "").trim().toLowerCase();
    else if (bloque.startsWith("No se logró hablar")) salida.sinContacto = true;
    else salida.resumen.push(bloque);
  }
  return salida;
}
