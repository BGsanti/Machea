/**
 * Cuánto ocuparía el zip ya descomprimido, sumando lo que declara su directorio central, sin descomprimir nada.
 * null si no es un zip que entendamos (o es ZIP64, que una hoja de proyectos no necesita).
 */
export function tamanoDescomprimido(zip: Uint8Array): number | null {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let fin = -1;
  for (let i = zip.byteLength - 22; i >= Math.max(0, zip.byteLength - 22 - 0xffff); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) return null;
  const entradas = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  if (entradas === 0xffff || p === 0xffffffff) return null;
  let total = 0;
  for (let n = 0; n < entradas; n++) {
    if (p + 46 > zip.byteLength || v.getUint32(p, true) !== 0x02014b50) return null;
    const tamano = v.getUint32(p + 24, true);
    if (tamano === 0xffffffff) return null;
    total += tamano;
    p += 46 + v.getUint16(p + 28, true) + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return total;
}
