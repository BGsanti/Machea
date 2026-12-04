import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Dónde viven las fotos de los proyectos y los logos. En producción, Supabase Storage (un bucket privado; las fotos se
 * sirven por /api/fotos/<id>, que decide quién puede verlas). En desarrollo, una carpeta local, como PGlite.
 * El disco de Vercel es efímero: en producción sin Supabase no se arranca, para no perder fotos en silencio.
 */
export interface AlmacenArchivos {
  guardar(llave: string, datos: Uint8Array, tipo: string): Promise<void>;
  leer(llave: string): Promise<Uint8Array | null>;
  borrar(llave: string): Promise<void>;
}

/** «empresa/proyectos/id/foto.webp»: letras, números, guiones, puntos y «/», sin «..» ni tramos vacíos. */
export function llaveValida(llave: string): boolean {
  return llave.length <= 200 && /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/.test(llave) && !llave.split("/").includes("..");
}

function exigirLlave(llave: string) {
  if (!llaveValida(llave)) throw new Error("Llave de archivo no válida.");
}

export class AlmacenDisco implements AlmacenArchivos {
  private readonly base: string;
  constructor(carpeta: string) {
    this.base = path.resolve(carpeta);
  }
  private ruta(llave: string): string {
    exigirLlave(llave);
    const ruta = path.resolve(this.base, ...llave.split("/"));
    if (!ruta.startsWith(this.base + path.sep)) throw new Error("Llave de archivo no válida.");
    return ruta;
  }
  async guardar(llave: string, datos: Uint8Array, _tipo?: string) {
    const ruta = this.ruta(llave);
    await mkdir(path.dirname(ruta), { recursive: true });
    await writeFile(ruta, datos);
  }
  async leer(llave: string) {
    try {
      return new Uint8Array(await readFile(this.ruta(llave)));
    } catch {
      return null;
    }
  }
  async borrar(llave: string) {
    await rm(this.ruta(llave), { force: true });
  }
}

export class AlmacenSupabase implements AlmacenArchivos {
  private readonly url: string;
  constructor(
    url: string,
    private readonly llaveServicio: string,
    private readonly bucket: string,
    private readonly pedir: typeof fetch = fetch,
  ) {
    this.url = url.replace(/\/+$/, "");
  }
  private cabeceras(extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${this.llaveServicio}`, apikey: this.llaveServicio, ...extra };
  }
  async guardar(llave: string, datos: Uint8Array, tipo: string) {
    exigirLlave(llave);
    const r = await this.pedir(`${this.url}/storage/v1/object/${this.bucket}/${llave}`, {
      method: "POST",
      headers: this.cabeceras({ "Content-Type": tipo, "x-upsert": "true", "Cache-Control": "max-age=31536000" }),
      body: datos as BodyInit,
    });
    if (!r.ok) throw new Error(`No se pudo guardar el archivo (Storage ${r.status}).`);
  }
  async leer(llave: string) {
    if (!llaveValida(llave)) return null;
    const r = await this.pedir(`${this.url}/storage/v1/object/${this.bucket}/${llave}`, { headers: this.cabeceras() });
    if (r.status === 404 || r.status === 400) return null;
    if (!r.ok) throw new Error(`No se pudo leer el archivo (Storage ${r.status}).`);
    return new Uint8Array(await r.arrayBuffer());
  }
  async borrar(llave: string) {
    exigirLlave(llave);
    await this.pedir(`${this.url}/storage/v1/object/${this.bucket}`, {
      method: "DELETE",
      headers: this.cabeceras({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefixes: [llave] }),
    });
  }
}

type Entorno = Record<string, string | undefined>;

export function almacenDeArchivos(env: Entorno = process.env): AlmacenArchivos {
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY) {
    return new AlmacenSupabase(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, env.CRM_ARCHIVOS_BUCKET || "crm-archivos");
  }
  if (env.NODE_ENV === "production" && !env.CRM_ARCHIVOS_DIR) {
    throw new Error("Falta SUPABASE_URL y SUPABASE_SERVICE_KEY: en producción las fotos se guardan en Supabase Storage.");
  }
  return new AlmacenDisco(env.CRM_ARCHIVOS_DIR || path.join(process.cwd(), ".data", "archivos"));
}

let unico: AlmacenArchivos | null = null;
export function almacen(): AlmacenArchivos {
  return (unico ??= almacenDeArchivos());
}
