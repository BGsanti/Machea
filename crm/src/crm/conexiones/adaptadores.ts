import { ErrorExterno, type Pedir } from "./pedir";

/**
 * Cómo se leen los contactos de cada CRM. Cada adaptador pide UNA página y la devuelve con la misma forma; no sabe nada de la
 * base de datos ni de Machea. Solo leen: ninguno escribe ni borra en el otro CRM.
 */
export interface ContactoExterno {
  externoId: string;
  /** El nombre completo, si el CRM no separa los apellidos. */
  nombre: string | null;
  apellidos: string | null;
  telefono: string | null;
  email: string | null;
  ciudad: string | null;
  interes: string | null;
  /** De dónde había llegado, como lo decía el otro CRM: «Metrocuadrado», «Referido»… */
  origen: string | null;
  nota: string | null;
  creadoEn: Date | null;
  noContactar: boolean;
}
export interface PaginaExterna {
  contactos: ContactoExterno[];
  /** Con qué pedir la página siguiente. Null: no hay más. */
  siguiente: string | null;
  total: number | null;
}
export type Claves = Record<string, string>;
interface Adaptador {
  /** Revisa la forma de las claves antes de llamar a nadie. Devuelve qué está mal, o null. */
  revisar: (c: Claves) => string | null;
  /** Cambia un código de un solo uso por la clave que se guarda (Zoho). */
  canjear?: (c: Claves, pedir: Pedir) => Promise<Claves>;
  /** Lo que se hace una vez por tanda, antes de pedir páginas: conseguir un token corto (Zoho). */
  preparar?: (c: Claves, pedir: Pedir) => Promise<Claves>;
  pagina: (c: Claves, cursor: string | null, pedir: Pedir) => Promise<PaginaExterna>;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const lista = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
/** Texto corto y limpio, o null. */
export const texto = (v: unknown, max = 200): string | null => {
  if (typeof v !== "string" && typeof v !== "number") return null;
  // eslint-disable-next-line no-control-regex
  const t = String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
  return t || null;
};
const id = (v: unknown): string => texto(v, 80) ?? "";
/** «2026-03-01 10:20:00» sin zona es de Colombia; un número son segundos desde 1970. Una fecha del futuro o absurda se descarta. */
export function fecha(v: unknown): Date | null {
  let d: Date;
  if (typeof v === "number") d = new Date(v * 1000);
  else if (typeof v === "string" && v.trim()) d = new Date(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(v.trim()) ? `${v.trim().replace(" ", "T")}-05:00` : v.trim());
  else return null;
  const t = d.getTime();
  return Number.isFinite(t) && t > Date.UTC(1995, 0, 1) && t <= Date.now() ? d : null;
}
const VACIO: Omit<ContactoExterno, "externoId"> = { nombre: null, apellidos: null, telefono: null, email: null, ciudad: null, interes: null, origen: null, nota: null, creadoEn: null, noContactar: false };
const contacto = (c: Partial<ContactoExterno> & { externoId: string }): ContactoExterno => ({ ...VACIO, ...c });
const conId = (c: ContactoExterno[]) => c.filter((x) => x.externoId);
/** El primero marcado como principal o, si no hay, el primero con algo. */
const principal = (v: unknown, clave: string): string | null => {
  const l = lista(v);
  return texto((l.find((x) => x.primary && x[clave]) ?? l.find((x) => x[clave]))?.[clave]);
};
const numero = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : 0);
const faltan = (c: Claves, ...ids: string[]) => (ids.some((i) => !c[i]) ? "Completa todos los datos." : null);
const sinEspacios = (v: string) => /^[\x21-\x7e]{6,3000}$/.test(v);
const claveRara = "Esa clave no parece completa: cópiala de nuevo, sin espacios.";

const POR_PAGINA_WASI = 100;
const wasi: Adaptador = {
  revisar: (c) => faltan(c, "empresa", "token") ?? (!/^\d{1,12}$/.test(c.empresa!) ? "El id_company es solo números." : !sinEspacios(c.token!) ? claveRara : null),
  async pagina(c, cursor, pedir) {
    const skip = numero(cursor);
    const r = obj(await pedir("https://api.wasi.co/v1/client/search", { formulario: { id_company: c.empresa!, wasi_token: c.token!, take: String(POR_PAGINA_WASI), skip: String(skip), order: "asc", order_by: "created_at" } }));
    if (r.status === "error") {
      if (String(r.code) === "1") throw new ErrorExterno("Tu plan de Wasi no incluye la API (es de los planes Pro y Enterprise). Exporta tus clientes y usa «Excel o CSV».", "clave");
      throw new ErrorExterno("Wasi no aceptó las credenciales. Revisa el id_company y el token.", "clave");
    }
    // La lista llega como un objeto con las llaves "0", "1", "2"…
    const filas = Object.keys(r).filter((k) => /^\d+$/.test(k)).map((k) => obj(r[k]));
    const total = Number(r.total);
    const leidos = skip + filas.length;
    return {
      contactos: conId(
        filas.map((f) =>
          contacto({
            externoId: id(f.id_client),
            nombre: texto(f.first_name),
            apellidos: texto(f.last_name),
            telefono: texto(f.cell_phone) ?? texto(f.phone),
            email: texto(f.email),
            ciudad: texto(f.city_label),
            origen: texto(f.client_origin_label, 80),
            nota: [texto(f.comment, 1500), texto(f.query, 1500)].filter(Boolean).join("\n") || null,
            creadoEn: fecha(f.created_at),
          }),
        ),
      ),
      siguiente: filas.length && (Number.isFinite(total) ? leidos < total : filas.length === POR_PAGINA_WASI) ? String(leidos) : null,
      total: Number.isFinite(total) ? total : null,
    };
  },
};

const hubspot: Adaptador = {
  revisar: (c) => faltan(c, "token") ?? (sinEspacios(c.token!) ? null : claveRara),
  async pagina(c, cursor, pedir) {
    const q = new URLSearchParams({ limit: "100", properties: "firstname,lastname,email,phone,mobilephone,city,createdate" });
    if (cursor) q.set("after", cursor);
    const r = obj(await pedir(`https://api.hubapi.com/crm/v3/objects/contacts?${q}`, { cabeceras: { authorization: `Bearer ${c.token}` } }));
    return {
      contactos: conId(
        lista(r.results).map((f) => {
          const p = obj(f.properties);
          return contacto({ externoId: id(f.id), nombre: texto(p.firstname), apellidos: texto(p.lastname), telefono: texto(p.mobilephone) ?? texto(p.phone), email: texto(p.email), ciudad: texto(p.city), creadoEn: fecha(p.createdate) });
        }),
      ),
      siguiente: texto(obj(obj(r.paging).next).after, 300),
      total: null,
    };
  },
};

const pipedrive: Adaptador = {
  revisar: (c) => faltan(c, "token") ?? (sinEspacios(c.token!) ? null : claveRara),
  async pagina(c, cursor, pedir) {
    const q = new URLSearchParams({ limit: "200" });
    if (cursor) q.set("cursor", cursor);
    const r = obj(await pedir(`https://api.pipedrive.com/api/v2/persons?${q}`, { cabeceras: { "x-api-token": c.token! } }));
    return {
      contactos: conId(
        lista(r.data).map((f) =>
          contacto({
            externoId: id(f.id),
            nombre: texto(f.first_name) ?? texto(f.name),
            apellidos: texto(f.last_name),
            telefono: principal(f.phones, "value"),
            email: principal(f.emails, "value"),
            creadoEn: fecha(f.add_time),
          }),
        ),
      ),
      siguiente: texto(obj(r.additional_data).next_cursor, 500),
      total: null,
    };
  },
};

const kommo: Adaptador = {
  // La gente pega la dirección completa: se deja solo el nombre.
  revisar: (c) => faltan(c, "subdominio", "token") ?? (!subdominioKommo(c.subdominio!) ? "Escribe solo lo que va antes de .kommo.com." : !sinEspacios(c.token!) ? claveRara : null),
  async pagina(c, cursor, pedir) {
    const pagina = numero(cursor) || 1;
    const r = obj(await pedir(`https://${subdominioKommo(c.subdominio!)}.kommo.com/api/v4/contacts?page=${pagina}&limit=250`, { cabeceras: { authorization: `Bearer ${c.token}` } }));
    const filas = lista(obj(r._embedded).contacts);
    const campo = (f: Obj, codigo: string) => texto(lista(lista(f.custom_fields_values).find((x) => x.field_code === codigo)?.values)[0]?.value);
    return {
      contactos: conId(filas.map((f) => contacto({ externoId: id(f.id), nombre: texto(f.first_name) ?? texto(f.name), apellidos: texto(f.last_name), telefono: campo(f, "PHONE"), email: campo(f, "EMAIL"), creadoEn: fecha(f.created_at) }))),
      // Sin más páginas responde 204, sin cuerpo.
      siguiente: filas.length ? String(pagina + 1) : null,
      total: null,
    };
  },
};
const subdominioKommo = (v: string): string | null => /^(?:https?:\/\/)?([a-z0-9][a-z0-9-]{0,62})(?:\.kommo\.com)?\/?$/i.exec(v.trim())?.[1]?.toLowerCase() ?? null;

const POR_PAGINA_GHL = 100;
const gohighlevel: Adaptador = {
  revisar: (c) => faltan(c, "ubicacion", "token") ?? (!/^[A-Za-z0-9]{10,40}$/.test(c.ubicacion!) ? "El Location ID son letras y números, sin espacios." : !sinEspacios(c.token!) ? claveRara : null),
  async pagina(c, cursor, pedir) {
    const r = obj(
      await pedir("https://services.leadconnectorhq.com/contacts/search", {
        cabeceras: { authorization: `Bearer ${c.token}`, version: "v4" },
        json: { locationId: c.ubicacion, pageLimit: POR_PAGINA_GHL, ...(cursor ? { searchAfter: JSON.parse(cursor) } : {}) },
      }),
    );
    const filas = lista(r.contacts);
    const ultimo = filas.at(-1)?.searchAfter;
    return {
      contactos: conId(
        filas.map((f) =>
          contacto({
            externoId: id(f.id),
            nombre: texto(f.firstName),
            apellidos: texto(f.lastName),
            telefono: texto(f.phone),
            email: texto(f.email),
            ciudad: texto(f.city),
            origen: texto(f.source, 80),
            creadoEn: fecha(f.dateAdded),
            noContactar: f.dnd === true,
          }),
        ),
      ),
      siguiente: filas.length === POR_PAGINA_GHL && Array.isArray(ultimo) ? JSON.stringify(ultimo) : null,
      total: typeof r.total === "number" ? r.total : null,
    };
  },
};

const CENTROS_ZOHO = ["com", "eu", "in", "com.au", "jp", "sa"];
const zoho: Adaptador = {
  revisar: (c) =>
    faltan(c, "centro", "modulo", "cliente", "secreto", "codigo") ??
    (!CENTROS_ZOHO.includes(c.centro!) || !["Leads", "Contacts"].includes(c.modulo!) ? "Elige una opción de la lista." : ![c.cliente!, c.secreto!, c.codigo!].every(sinEspacios) ? claveRara : null),
  async canjear(c, pedir) {
    const r = obj(await pedir(`https://accounts.zoho.${c.centro}/oauth/v2/token`, { formulario: { grant_type: "authorization_code", client_id: c.cliente!, client_secret: c.secreto!, code: c.codigo! } }));
    const refresco = texto(r.refresh_token, 500);
    if (!refresco) throw new ErrorExterno("Zoho no aceptó el código: dura 10 minutos y sirve una sola vez. Genera otro y pégalo.", "clave");
    return { centro: c.centro!, modulo: c.modulo!, cliente: c.cliente!, secreto: c.secreto!, refresco };
  },
  async preparar(c, pedir) {
    const r = obj(await pedir(`https://accounts.zoho.${c.centro}/oauth/v2/token`, { formulario: { grant_type: "refresh_token", client_id: c.cliente!, client_secret: c.secreto!, refresh_token: c.refresco! } }));
    const acceso = texto(r.access_token, 500);
    if (!acceso) throw new ErrorExterno("Zoho ya no acepta esta conexión. Vuelve a conectarla con un código nuevo.", "clave");
    return { ...c, acceso };
  },
  async pagina(c, cursor, pedir) {
    const q = new URLSearchParams({ fields: `First_Name,Last_Name,Phone,Mobile,Email,Created_Time,Description,Lead_Source,${c.modulo === "Leads" ? "City" : "Mailing_City"}`, per_page: "200" });
    if (cursor) q.set("page_token", cursor);
    const r = obj(await pedir(`https://www.zohoapis.${c.centro}/crm/v8/${c.modulo}?${q}`, { cabeceras: { authorization: `Zoho-oauthtoken ${c.acceso}` } }));
    const info = obj(r.info);
    return {
      contactos: conId(
        lista(r.data).map((f) =>
          contacto({
            externoId: id(f.id),
            nombre: texto(f.First_Name),
            apellidos: texto(f.Last_Name),
            telefono: texto(f.Mobile) ?? texto(f.Phone),
            email: texto(f.Email),
            ciudad: texto(f.City) ?? texto(f.Mailing_City),
            origen: texto(f.Lead_Source, 80),
            nota: texto(f.Description, 1500),
            creadoEn: fecha(f.Created_Time),
          }),
        ),
      ),
      siguiente: info.more_records === true ? texto(info.next_page_token, 1000) : null,
      total: null,
    };
  },
};

/** Solo la nube de Bitrix24 y solo la forma de un webhook entrante: https://empresa.bitrix24.es/rest/1/clave/ */
const webhookBitrix = (v: string): string | null => /^(https:\/\/[a-z0-9-]+\.bitrix24\.[a-z]{2,3}(?:\.[a-z]{2})?\/rest\/\d+\/[A-Za-z0-9]+)(?:\/.*)?$/.exec(v.trim())?.[1] ?? null;
const bitrix24: Adaptador = {
  revisar: (c) => faltan(c, "webhook") ?? (webhookBitrix(c.webhook!) ? null : "La dirección debe verse así: https://miempresa.bitrix24.es/rest/1/abc123/"),
  async pagina(c, cursor, pedir) {
    const r = obj(
      await pedir(`${webhookBitrix(c.webhook!)}/crm.contact.list.json`, {
        json: { select: ["ID", "NAME", "LAST_NAME", "PHONE", "EMAIL", "DATE_CREATE", "COMMENTS", "ADDRESS_CITY"], order: { ID: "ASC" }, start: numero(cursor) },
      }),
    );
    return {
      contactos: conId(
        lista(r.result).map((f) =>
          contacto({
            externoId: id(f.ID),
            nombre: texto(f.NAME),
            apellidos: texto(f.LAST_NAME),
            telefono: principal(f.PHONE, "VALUE"),
            email: principal(f.EMAIL, "VALUE"),
            ciudad: texto(f.ADDRESS_CITY),
            nota: texto(typeof f.COMMENTS === "string" ? f.COMMENTS.replace(/<[^>]*>/g, " ") : null, 1500),
            creadoEn: fecha(f.DATE_CREATE),
          }),
        ),
      ),
      siguiente: typeof r.next === "number" ? String(r.next) : null,
      total: typeof r.total === "number" ? r.total : null,
    };
  },
};

export const ADAPTADORES: Record<string, Adaptador> = { wasi, hubspot, kommo, pipedrive, gohighlevel, zoho, bitrix24 };
