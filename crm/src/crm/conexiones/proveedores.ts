/**
 * Los CRMs de donde se pueden traer contactos. Puro: lo usan la pantalla y el servidor. `via` dice cómo entra cada uno:
 * «clave» (se pega una clave y el CRM trae y mantiene todo al día) o «archivo» (no tiene API pública: se sube su Excel o CSV).
 */
export interface CampoClave {
  id: string;
  etiqueta: string;
  ejemplo: string;
  secreto?: boolean;
  opciones?: { valor: string; etiqueta: string }[];
}
export interface Proveedor {
  id: string;
  nombre: string;
  /** Dos letras y un color fijo (igual en modo oscuro) para su ficha: no se usan logos ajenos. */
  sigla: string;
  color: string;
  para: string;
  via: "clave" | "archivo";
  inmobiliario?: boolean;
  /** Cómo conseguir la clave (o el archivo), en orden. */
  pasos: string[];
  campos: CampoClave[];
  /** Algo que conviene saber antes de empezar. */
  ojo?: string;
  ayuda?: string;
}

export const PROVEEDORES: Proveedor[] = [
  {
    id: "wasi",
    nombre: "Wasi",
    sigla: "Wa",
    color: "#0284c7",
    para: "Tus clientes, con el portal de donde llegó cada uno.",
    via: "clave",
    inmobiliario: true,
    pasos: ["Escríbele al soporte de Wasi y pide las credenciales de la API de tu cuenta.", "Te dan dos datos: el número de tu empresa (id_company) y un token (wasi_token).", "Pégalos aquí abajo."],
    campos: [
      { id: "empresa", etiqueta: "id_company", ejemplo: "123456" },
      { id: "token", etiqueta: "wasi_token", ejemplo: "abcd_1234_…", secreto: true },
    ],
    ojo: "Wasi solo da la API en sus planes Pro y Enterprise. Si el tuyo es otro, exporta tus clientes y usa «Excel o CSV».",
    ayuda: "https://api.wasi.co/docs/en/guide/getting-started.html",
  },
  {
    id: "hubspot",
    nombre: "HubSpot",
    sigla: "Hs",
    color: "#c2410c",
    para: "Todos tus contactos, y los nuevos cada pocas horas.",
    via: "clave",
    pasos: ["En HubSpot entra a Development → Keys → Service keys y crea una.", "Dale solo este permiso: crm.objects.contacts.read.", "Pulsa Show, cópiala y pégala aquí."],
    campos: [{ id: "token", etiqueta: "Clave de servicio", ejemplo: "pat-na1-…", secreto: true }],
    ojo: "La crea un superadministrador de HubSpot. Si ya tienes el token de una app privada de antes, también sirve.",
    ayuda: "https://developers.hubspot.com/docs/apps/developer-platform/build-apps/authentication/account-service-keys",
  },
  {
    id: "kommo",
    nombre: "Kommo",
    sigla: "Ko",
    color: "#2563eb",
    para: "Los contactos de tus chats y embudos.",
    via: "clave",
    pasos: ["En Kommo entra a Ajustes → Integraciones → Crear integración → Privada.", "En «Keys and scopes» (llaves y alcances) genera un token de larga duración.", "Copia también tu dirección: lo que va antes de .kommo.com."],
    campos: [
      { id: "subdominio", etiqueta: "Tu dirección en Kommo", ejemplo: "miempresa" },
      { id: "token", etiqueta: "Token de larga duración", ejemplo: "eyJ0eXAi…", secreto: true },
    ],
    ojo: "El token vence en la fecha que elijas al crearlo. Cuando venza te avisamos aquí para que pegues uno nuevo.",
    ayuda: "https://developers.kommo.com/reference/contacts-list",
  },
  {
    id: "pipedrive",
    nombre: "Pipedrive",
    sigla: "Pd",
    color: "#047857",
    para: "Las personas de tus tratos.",
    via: "clave",
    pasos: ["En Pipedrive toca tu foto → Preferencias personales → API.", "Copia tu token personal y pégalo aquí."],
    campos: [{ id: "token", etiqueta: "Token de la API", ejemplo: "0a1b2c3d…", secreto: true }],
    ojo: "Trae lo que puede ver la persona dueña del token: usa la de alguien que vea todos los contactos.",
    ayuda: "https://pipedrive.readme.io/docs/core-api-concepts-authentication",
  },
  {
    id: "gohighlevel",
    nombre: "GoHighLevel",
    sigla: "GH",
    color: "#4f46e5",
    para: "Los contactos de una subcuenta.",
    via: "clave",
    pasos: ["En tu subcuenta entra a Settings → Private Integrations → Create new integration.", "Marca solo el permiso View Contacts y copia el token.", "El Location ID está en Settings → Business Profile."],
    campos: [
      { id: "ubicacion", etiqueta: "Location ID", ejemplo: "ve9EPM428h8vShlRW1KT" },
      { id: "token", etiqueta: "Token de la integración", ejemplo: "pit-…", secreto: true },
    ],
    ayuda: "https://marketplace.gohighlevel.com/docs/ghl/contacts/search-contacts-advanced",
  },
  {
    id: "zoho",
    nombre: "Zoho CRM",
    sigla: "Zo",
    color: "#dc2626",
    para: "Tus posibles clientes (Leads) o tus contactos.",
    via: "clave",
    pasos: [
      "Entra a api-console.zoho.com y crea un «Self Client». Copia el Client ID y el Client Secret.",
      "En «Generate Code» escribe el alcance ZohoCRM.modules.READ, elige 10 minutos y genera el código.",
      "Pega los tres datos aquí antes de que venza el código.",
    ],
    campos: [
      { id: "centro", etiqueta: "Tu Zoho termina en", ejemplo: "com", opciones: ["com", "eu", "in", "com.au", "jp", "sa"].map((v) => ({ valor: v, etiqueta: `zoho.${v}` })) },
      { id: "modulo", etiqueta: "Qué traer", ejemplo: "Leads", opciones: [{ valor: "Leads", etiqueta: "Posibles clientes (Leads)" }, { valor: "Contacts", etiqueta: "Contactos" }] },
      { id: "cliente", etiqueta: "Client ID", ejemplo: "1000.ABC…" },
      { id: "secreto", etiqueta: "Client Secret", ejemplo: "a1b2c3…", secreto: true },
      { id: "codigo", etiqueta: "Código generado", ejemplo: "1000.8cb9…", secreto: true },
    ],
    ayuda: "https://www.zoho.com/crm/developer/docs/api/v8/get-records.html",
  },
  {
    id: "bitrix24",
    nombre: "Bitrix24",
    sigla: "B24",
    color: "#0e7490",
    para: "Los contactos de tu CRM en la nube de Bitrix24.",
    via: "clave",
    pasos: ["En Bitrix24 entra a Recursos para desarrolladores → Otros → Webhook entrante.", "Dale solo el permiso CRM (crm).", "Copia la dirección completa y pégala aquí."],
    campos: [{ id: "webhook", etiqueta: "Dirección del webhook entrante", ejemplo: "https://miempresa.bitrix24.es/rest/1/abc123/", secreto: true }],
    ayuda: "https://apidocs.bitrix24.com/api-reference/crm/contacts/crm-contact-list.html",
  },
  ...(
    [
      ["sinco", "Sinco ERP / CBR", "Si", "#475569", "Constructoras: tus prospectos y compradores."],
      ["smarthome", "SmartHome", "SH", "#475569", "Constructoras: los visitantes y cotizaciones de tus salas."],
      ["domus", "Domus", "Do", "#475569", "Inmobiliarias: tus clientes y solicitudes."],
      ["salesforce", "Salesforce", "Sf", "#475569", "Candidatos y contactos, con un informe exportado."],
    ] as const
  ).map(([id, nombre, sigla, color, para]): Proveedor => ({
    id,
    nombre,
    sigla,
    color,
    para,
    via: "archivo",
    inmobiliario: id !== "salesforce",
    pasos: [`En ${nombre}, abre la lista de clientes o prospectos y expórtala a Excel o CSV.`, "Súbela aquí: reconocemos las columnas y nos saltamos a quien ya tengas."],
    campos: [],
    ojo: id === "salesforce" ? "Salesforce cerró la creación de conexiones sencillas. Por ahora el camino corto es el archivo." : `No encontramos una API pública de ${nombre}. Si tu proveedor te da una, avísanos y la conectamos.`,
  })),
];

export const proveedorDe = (id: unknown): Proveedor | undefined => PROVEEDORES.find((p) => p.id === id);

/** Lo que declara quien conecta. Se guarda con su nombre y la fecha. */
export const TEXTO_AUTORIZACION =
  "Estas personas le dieron sus datos a mi empresa y la autorizaron a contactarlas. Si alguna pidió no ser contactada, la marcaré como «No contactar».";
