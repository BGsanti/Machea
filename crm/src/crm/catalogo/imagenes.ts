import sharp from "sharp";

/**
 * Las fotos de los proyectos y el logo llegan de afuera: se aceptan solo JPG, PNG y WEBP (reconocidos por sus bytes,
 * no por el nombre ni por lo que diga el navegador) y siempre se vuelven a codificar. Así no pasa un SVG con
 * código, un archivo disfrazado ni los metadatos de la cámara (la ubicación de quien tomó la foto, por ejemplo).
 */

export const LIMITE_BYTES_IMAGEN = 8 * 1024 * 1024;
/** Tope de píxeles al decodificar: una imagen diminuta en bytes puede declararse enorme para agotar la memoria. */
const LIMITE_PIXELES = 50_000_000;

export class ErrorImagen extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorImagen";
  }
}

export type TipoImagen = "jpeg" | "png" | "webp";

export function tipoDeImagen(datos: Uint8Array): TipoImagen | null {
  const empieza = (desde: number, ...bytes: number[]) => bytes.every((b, i) => datos[desde + i] === b);
  if (empieza(0, 0xff, 0xd8, 0xff)) return "jpeg";
  if (empieza(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (empieza(0, 0x52, 0x49, 0x46, 0x46) && empieza(8, 0x57, 0x45, 0x42, 0x50)) return "webp";
  return null;
}

export interface ImagenLista {
  datos: Uint8Array;
  tipo: "image/webp";
  ancho: number;
  alto: number;
  bytes: number;
}

/** Valida, gira según la cámara, achica (sin agrandar) hasta `maxLado` y guarda como WEBP sin metadatos. */
export async function procesarImagen(datos: Uint8Array, { maxLado }: { maxLado: number }): Promise<ImagenLista> {
  if (datos.byteLength === 0) throw new ErrorImagen("La imagen está vacía.");
  if (datos.byteLength > LIMITE_BYTES_IMAGEN) throw new ErrorImagen("La imagen pesa más de 8 MB.");
  if (!tipoDeImagen(datos)) throw new ErrorImagen("Solo se aceptan imágenes JPG, PNG o WEBP.");
  try {
    const { data, info } = await sharp(datos, { limitInputPixels: LIMITE_PIXELES, failOn: "error" })
      .rotate()
      .resize({ width: maxLado, height: maxLado, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { datos: new Uint8Array(data), tipo: "image/webp", ancho: info.width, alto: info.height, bytes: data.byteLength };
  } catch {
    throw new ErrorImagen("No pudimos abrir esta imagen. Pruebe con otra o guárdela de nuevo como JPG.");
  }
}
