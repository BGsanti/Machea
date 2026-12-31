import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Todas las tablas viven en el esquema `crm`: así el CRM puede compartir la base de datos de Machea
 * sin chocar con sus tablas y sin quedar expuesto por PostgREST (que solo publica `public`).
 */
export const crm = pgSchema("crm");

const marcaTiempo = () => timestamp({ withTimezone: true, mode: "date" });
const moneda = () => numeric({ precision: 16, scale: 2, mode: "number" });

// ---------------------------------------------------------------------------
// Empresas. Cada constructora o inmobiliaria con cuenta en Machea es una empresa, y todos sus
// datos llevan su `empresaId`. Con el login de Machea, el id es el de su cuenta (acceso.cuentas.id).
// ---------------------------------------------------------------------------

export const empresas = crm.table("empresas", {
  id: uuid().primaryKey().defaultRandom(),
  nombre: text().notNull(),
  creadaEn: timestamp({ withTimezone: true, mode: "date" }).notNull().defaultNow(),
  /** Prueba gratis: cuántos leads admite en total. Null: sin tope (cliente de pago o cuenta del equipo). */
  pruebaLeadsMax: integer(),
  /** Prueba gratis: desde qué momento deja de admitir leads nuevos. Null: no vence. */
  pruebaVenceEn: timestamp({ withTimezone: true, mode: "date" }),
  /** Plan de créditos (src/crm/creditos/tarifas.ts). Null: sin plan, solo se mide y no hay tope. Lo asigna Machea. */
  plan: text(),
  /** Créditos al mes acordados con esta empresa, si no son los del plan. */
  creditosMes: integer(),
});

const empresa = () =>
  uuid()
    .notNull()
    .references(() => empresas.id, { onDelete: "cascade" });

/** Numeración propia de cada empresa (facturas, casos): FAC-1 empieza en 1 para todas. */
export const contadores = crm.table(
  "contadores",
  {
    empresaId: empresa(),
    objeto: text().notNull(),
    valor: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.empresaId, t.objeto] })],
);

// ---------------------------------------------------------------------------
// Autenticación (Better Auth). Los nombres de las propiedades los fija Better Auth.
// ---------------------------------------------------------------------------

export const usuarios = crm.table("usuarios", {
  id: text().primaryKey(),
  // Opcional solo para que Better Auth pueda crear el usuario antes de asignarle la empresa;
  // la sesión rechaza a cualquier usuario sin empresa.
  empresaId: uuid().references(() => empresas.id, { onDelete: "cascade" }),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  /** admin (dueño), gerente, asesor o lectura (src/auth/permisos.ts). El valor antiguo «usuario» cuenta como asesor. */
  rol: text().notNull().default("usuario"),
  alias: text(),
  /** Una persona desactivada no puede entrar, pero sus registros se conservan. */
  activo: boolean().notNull().default(true),
  /** Si entra en el reparto de leads nuevos. Se enciende al invitar a un asesor; el dueño y los gerentes no entran salvo que se pida. */
  recibeLeads: boolean().notNull().default(false),
  /** Para avisarle por WhatsApp cuando le llega un lead (más adelante). */
  telefono: text(),
  ultimoAcceso: marcaTiempo(),
  createdAt: marcaTiempo().notNull().defaultNow(),
  updatedAt: marcaTiempo().notNull().defaultNow(),
});

/**
 * Invitaciones al equipo. Solo se guarda el SHA-256 del token del enlace. Con el login de Machea el backend
 * (api/acceso.py, `POST /api/cuentas/unirse`) crea la cuenta de la persona invitada y marca la invitación como usada.
 */
export const invitaciones = crm.table(
  "invitaciones",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    hash: text().notNull().unique(),
    nombre: text().notNull(),
    correo: text().notNull(),
    rol: text().notNull(),
    invitadaPorId: text().references(() => usuarios.id, { onDelete: "set null" }),
    expira: marcaTiempo().notNull(),
    usadaEn: marcaTiempo(),
    /** La cuenta de Machea que se creó al aceptarla (solo con el login de Machea). */
    cuentaId: text(),
    creadaEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.empresaId), index().on(t.cuentaId)],
);

export const sesiones = crm.table("sesiones", {
  id: text().primaryKey(),
  expiresAt: marcaTiempo().notNull(),
  token: text().notNull().unique(),
  ipAddress: text(),
  userAgent: text(),
  userId: text()
    .notNull()
    .references(() => usuarios.id, { onDelete: "cascade" }),
  createdAt: marcaTiempo().notNull().defaultNow(),
  updatedAt: marcaTiempo().notNull().defaultNow(),
});

export const cuentasAuth = crm.table("cuentas_auth", {
  id: text().primaryKey(),
  accountId: text().notNull(),
  providerId: text().notNull(),
  userId: text()
    .notNull()
    .references(() => usuarios.id, { onDelete: "cascade" }),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: marcaTiempo(),
  refreshTokenExpiresAt: marcaTiempo(),
  scope: text(),
  password: text(),
  createdAt: marcaTiempo().notNull().defaultNow(),
  updatedAt: marcaTiempo().notNull().defaultNow(),
});

export const verificaciones = crm.table("verificaciones", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: marcaTiempo().notNull(),
  createdAt: marcaTiempo().notNull().defaultNow(),
  updatedAt: marcaTiempo().notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Columnas comunes de los objetos del CRM
// ---------------------------------------------------------------------------

const comunes = () => ({
  id: uuid().primaryKey().defaultRandom(),
  empresaId: empresa(),
  propietarioId: text().references(() => usuarios.id, { onDelete: "set null" }),
  creadoPorId: text().references(() => usuarios.id, { onDelete: "set null" }),
  creadoEn: marcaTiempo().notNull().defaultNow(),
  actualizadoEn: marcaTiempo().notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Ventas
// ---------------------------------------------------------------------------

export const cuentas = crm.table(
  "cuentas",
  {
    ...comunes(),
    nombre: text().notNull(),
    sitioWeb: text(),
    tipo: text(),
    descripcion: text(),
    cuentaPrincipalId: uuid(),
    telefono: text(),
    facturacionPais: text(),
    facturacionCalle: text(),
    facturacionCiudad: text(),
    facturacionEstado: text(),
    facturacionCodigoPostal: text(),
    envioPais: text(),
    envioCalle: text(),
    envioCiudad: text(),
    envioEstado: text(),
    envioCodigoPostal: text(),
  },
  (t) => [index().on(t.nombre)],
);

export const contactos = crm.table(
  "contactos",
  {
    ...comunes(),
    tratamiento: text(),
    nombre: text(),
    apellidos: text().notNull(),
    cuentaId: uuid().references(() => cuentas.id, { onDelete: "set null" }),
    cargo: text(),
    supervisorId: uuid(),
    descripcion: text(),
    telefono: text(),
    email: text(),
    correoPais: text(),
    correoCalle: text(),
    correoCiudad: text(),
    correoEstado: text(),
    correoCodigoPostal: text(),
  },
  (t) => [index().on(t.apellidos), index().on(t.cuentaId)],
);

export const candidatos = crm.table(
  "candidatos",
  {
    ...comunes(),
    estado: text().notNull().default("nuevo"),
    tratamiento: text(),
    nombre: text(),
    apellidos: text().notNull(),
    compania: text().notNull(),
    cargo: text(),
    sitioWeb: text(),
    descripcion: text(),
    valoracion: text(),
    telefono: text(),
    email: text(),
    pais: text(),
    calle: text(),
    ciudad: text(),
    estadoProvincia: text(),
    codigoPostal: text(),
    numeroEmpleados: integer(),
    ingresosAnuales: moneda(),
    origen: text(),
    sector: text(),
    convertido: boolean().notNull().default(false),
    convertidoEn: marcaTiempo(),
    cuentaConvertidaId: uuid(),
    contactoConvertidoId: uuid(),
    oportunidadConvertidaId: uuid(),
    // Lo que lo trajo de Machea (ingesta.ts): evita repetirlo si la bandeja se procesa dos veces.
    origenExterno: text(),
    /** Proyecto, inmueble o producto por el que preguntó. */
    interes: text(),
    /** Lo que contestó en un formulario: [{ clave, etiqueta, valor }], tal como lo vio la persona. */
    respuestas: jsonb().$type<{ clave: string; etiqueta: string; valor: string }[]>(),
    /** Cuándo se le asignó a su asesor: con él se mide el tiempo de primera respuesta. */
    asignadoEn: marcaTiempo(),
    /** La primera vez que alguien lo contactó (resultado de llamada, cambio de estado). */
    primerContactoEn: marcaTiempo(),
    /**
     * De qué anuncio o página vino (utm_*, fbclid, cookies _fbp/_fbc, id del evento del píxel): lo que Meta necesita para
     * unir este lead con su anuncio al avisarle lo que pasó después (src/crm/meta/).
     */
    atribucion: jsonb().$type<Record<string, string>>(),
    /** Por qué canal llegó la primera vez (src/crm/canales/). Null: no se sabe, y se muestra así en vez de adivinar. */
    canalId: uuid().references((): AnyPgColumn => canales.id, { onDelete: "set null" }),
    /** Cómo se supo el canal, en palabras: «Trae el código de tu enlace», «Lo eligió alguien del equipo»… */
    canalMotivo: text(),
    /** La campaña, el conjunto y el anuncio del primer contacto, con el nombre que tenían en Meta o Google. */
    campana: text(),
    conjunto: text(),
    anuncio: text(),
    /**
     * De qué CRM se trajo (src/crm/conexiones/): hubspot, wasi… Null: llegó a Machea. Es un contacto de antes, así que no
     * cuenta para el reloj de respuesta ni se llama solo.
     */
    migradoDe: text(),
    /** La persona pidió que no la contacten: no entra en ninguna lista para reactivar. */
    noContactar: boolean().notNull().default(false),
    /** Qué papeles del crédito ya entregó (src/crm/automatizaciones/documentos.ts). Los archivos no se guardan. */
    documentos: jsonb().$type<{ tipo: "empleado" | "independiente"; estados: Record<string, "recibido" | "no_aplica"> }>(),
  },
  (t) => [
    index().on(t.empresaId, t.canalId),
    index().on(t.apellidos),
    index().on(t.estado),
    index().on(t.propietarioId),
    uniqueIndex().on(t.empresaId, t.origenExterno).where(sql`${t.origenExterno} is not null`),
  ],
);

export const listasPrecios = crm.table("listas_precios", {
  ...comunes(),
  nombre: text().notNull(),
  activo: boolean().notNull().default(true),
  estandar: boolean().notNull().default(false),
  descripcion: text(),
  validoDesde: marcaTiempo(),
  validoHasta: marcaTiempo(),
});

export const oportunidades = crm.table(
  "oportunidades",
  {
    ...comunes(),
    nombre: text().notNull(),
    cuentaId: uuid().references(() => cuentas.id, { onDelete: "set null" }),
    fechaCierre: date({ mode: "string" }).notNull(),
    importe: moneda(),
    descripcion: text(),
    etapa: text().notNull().default("calificar"),
    probabilidad: integer(),
    categoriaPrevision: text().notNull().default("pipeline"),
    siguientePaso: text(),
    listaPreciosId: uuid().references(() => listasPrecios.id, { onDelete: "set null" }),
    origen: text(),
  },
  (t) => [index().on(t.etapa), index().on(t.cuentaId)],
);

export const productos = crm.table("productos", {
  ...comunes(),
  nombre: text().notNull(),
  familia: text(),
  codigo: text(),
  sku: text(),
  activo: boolean().notNull().default(true),
  descripcion: text(),
});

export const entradasListaPrecios = crm.table(
  "entradas_lista_precios",
  {
    ...comunes(),
    listaPreciosId: uuid()
      .notNull()
      .references(() => listasPrecios.id, { onDelete: "cascade" }),
    productoId: uuid()
      .notNull()
      .references(() => productos.id, { onDelete: "cascade" }),
    precio: moneda().notNull(),
    activo: boolean().notNull().default(true),
  },
  (t) => [uniqueIndex().on(t.listaPreciosId, t.productoId)],
);

export const productosOportunidad = crm.table("productos_oportunidad", {
  ...comunes(),
  oportunidadId: uuid()
    .notNull()
    .references(() => oportunidades.id, { onDelete: "cascade" }),
  productoId: uuid()
    .notNull()
    .references(() => productos.id, { onDelete: "restrict" }),
  cantidad: numeric({ precision: 14, scale: 2, mode: "number" }).notNull().default(1),
  precioUnitario: moneda().notNull(),
  descuento: numeric({ precision: 5, scale: 2, mode: "number" }),
  descripcion: text(),
});

export const facturas = crm.table("facturas", {
  ...comunes(),
  // Lo asigna repositorio.crear con crm.contadores, por empresa.
  numero: integer().notNull(),
  oportunidadId: uuid().references(() => oportunidades.id, { onDelete: "set null" }),
  cuentaId: uuid().references(() => cuentas.id, { onDelete: "set null" }),
  fechaEmision: date({ mode: "string" }).notNull(),
  fechaVencimiento: date({ mode: "string" }),
  estado: text().notNull().default("borrador"),
  subtotal: moneda().notNull().default(0),
  impuestos: moneda().notNull().default(0),
  total: moneda().notNull().default(0),
  notas: text(),
}, (t) => [uniqueIndex().on(t.empresaId, t.numero)]);

export const lineasFactura = crm.table("lineas_factura", {
  id: uuid().primaryKey().defaultRandom(),
  empresaId: empresa(),
  facturaId: uuid()
    .notNull()
    .references(() => facturas.id, { onDelete: "cascade" }),
  descripcion: text().notNull(),
  cantidad: numeric({ precision: 14, scale: 2, mode: "number" }).notNull(),
  precioUnitario: moneda().notNull(),
  total: moneda().notNull(),
});

export const videollamadas = crm.table("videollamadas", {
  ...comunes(),
  asunto: text().notNull(),
  inicio: marcaTiempo().notNull(),
  duracionMinutos: integer().notNull().default(30),
  enlace: text(),
  estado: text().notNull().default("programada"),
  relacionadoObjeto: text(),
  relacionadoId: uuid(),
  notas: text(),
});

// ---------------------------------------------------------------------------
// Actividades
// ---------------------------------------------------------------------------

export const eventos = crm.table(
  "eventos",
  {
    ...comunes(),
    asunto: text().notNull(),
    descripcion: text(),
    inicio: marcaTiempo().notNull(),
    fin: marcaTiempo().notNull(),
    todoElDia: boolean().notNull().default(false),
    privado: boolean().notNull().default(false),
    ubicacion: text(),
    quienObjeto: text(),
    quienId: uuid(),
    relacionadoObjeto: text(),
    relacionadoId: uuid(),
    origenExterno: text(),
  },
  (t) => [
    index().on(t.inicio),
    index().on(t.relacionadoId),
    index().on(t.quienId),
    uniqueIndex().on(t.empresaId, t.origenExterno).where(sql`${t.origenExterno} is not null`),
  ],
);

export const tareas = crm.table(
  "tareas",
  {
    ...comunes(),
    asunto: text().notNull(),
    tipo: text().notNull().default("tarea"),
    fechaVencimiento: date({ mode: "string" }),
    comentarios: text(),
    estado: text().notNull().default("no_iniciada"),
    prioridad: text().notNull().default("normal"),
    quienObjeto: text(),
    quienId: uuid(),
    relacionadoObjeto: text(),
    relacionadoId: uuid(),
    completadaEn: marcaTiempo(),
    origenExterno: text(),
  },
  (t) => [
    index().on(t.relacionadoId),
    index().on(t.quienId),
    index().on(t.propietarioId),
    uniqueIndex().on(t.empresaId, t.origenExterno).where(sql`${t.origenExterno} is not null`),
  ],
);

// ---------------------------------------------------------------------------
// Servicio
// ---------------------------------------------------------------------------

export const casos = crm.table(
  "casos",
  {
    ...comunes(),
    // Lo asigna repositorio.crear con crm.contadores, por empresa.
    numero: integer().notNull(),
    estado: text().notNull().default("nuevo"),
    origen: text(),
    prioridad: text().notNull().default("media"),
    contactoId: uuid().references(() => contactos.id, { onDelete: "set null" }),
    cuentaId: uuid().references(() => cuentas.id, { onDelete: "set null" }),
    asunto: text(),
    descripcion: text(),
    notificarContacto: boolean().notNull().default(false),
    cerradoEn: marcaTiempo(),
  },
  (t) => [index().on(t.estado), uniqueIndex().on(t.empresaId, t.numero)],
);

export const carpetasTexto = crm.table("carpetas_texto", {
  ...comunes(),
  nombre: text().notNull(),
});

export const textosRapidos = crm.table("textos_rapidos", {
  ...comunes(),
  nombre: text().notNull(),
  mensaje: text().notNull(),
  carpetaId: uuid().references(() => carpetasTexto.id, { onDelete: "set null" }),
  categoria: text(),
  canales: text().array().notNull().default(sql`'{}'::text[]`),
  favorito: boolean().notNull().default(false),
});

export const articulos = crm.table("articulos", {
  ...comunes(),
  titulo: text().notNull(),
  nombreUrl: text(),
  contenido: text(),
  visibleCliente: boolean().notNull().default(false),
  estado: text().notNull().default("borrador"),
  version: integer().notNull().default(1),
  publicadoEn: marcaTiempo(),
  asignadoAId: text().references(() => usuarios.id, { onDelete: "set null" }),
  vistas: integer().notNull().default(0),
});

export const sesionesMensajeria = crm.table("sesiones_mensajeria", {
  ...comunes(),
  canal: text().notNull().default("whatsapp"),
  contactoId: uuid().references(() => contactos.id, { onDelete: "set null" }),
  estado: text().notNull().default("activa"),
  inicio: marcaTiempo().notNull().defaultNow(),
  fin: marcaTiempo(),
  resumen: text(),
});

// ---------------------------------------------------------------------------
// Marketing
// ---------------------------------------------------------------------------

export const campanas = crm.table("campanas", {
  ...comunes(),
  nombre: text().notNull(),
  tipo: text(),
  estado: text().notNull().default("planificada"),
  fechaInicio: date({ mode: "string" }),
  fechaFin: date({ mode: "string" }),
  presupuesto: moneda(),
  activa: boolean().notNull().default(true),
  descripcion: text(),
});

export const miembrosCampana = crm.table(
  "miembros_campana",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    campanaId: uuid()
      .notNull()
      .references(() => campanas.id, { onDelete: "cascade" }),
    objeto: text().notNull(),
    registroId: uuid().notNull(),
    estado: text().notNull().default("enviado"),
    agregadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [uniqueIndex().on(t.campanaId, t.objeto, t.registroId)],
);

export const correosLista = crm.table("correos_lista", {
  ...comunes(),
  asunto: text().notNull(),
  cuerpo: text().notNull(),
  objetoDestinatarios: text().notNull(),
  destinatarios: integer().notNull().default(0),
  estado: text().notNull().default("enviado"),
  enviadoEn: marcaTiempo(),
});

export const destinatariosCorreo = crm.table("destinatarios_correo", {
  id: uuid().primaryKey().defaultRandom(),
  empresaId: empresa(),
  correoId: uuid()
    .notNull()
    .references(() => correosLista.id, { onDelete: "cascade" }),
  objeto: text().notNull(),
  registroId: uuid().notNull(),
  email: text(),
  estado: text().notNull().default("registrado"),
});

// ---------------------------------------------------------------------------
// Comercio
// ---------------------------------------------------------------------------

export const establecimientos = crm.table("establecimientos", {
  ...comunes(),
  nombre: text().notNull(),
  slug: text(),
  moneda: text().notNull().default("COP"),
  estado: text().notNull().default("borrador"),
  listaPreciosId: uuid().references(() => listasPrecios.id, { onDelete: "set null" }),
  descripcion: text(),
});

// ---------------------------------------------------------------------------
// Automatización
// ---------------------------------------------------------------------------

export interface CondicionFlujo {
  campo: string;
  operador: "igual" | "distinto" | "contiene" | "mayor" | "menor" | "vacio" | "no_vacio" | "cambia";
  valor?: string;
}

export type AccionFlujo =
  | { tipo: "crear_tarea"; asunto: string; diasVencimiento?: number; prioridad?: "alta" | "normal" | "baja" }
  | { tipo: "actualizar_campo"; campo: string; valor: string }
  | { tipo: "notificar"; titulo: string; mensaje?: string }
  | { tipo: "llamar_webhook"; conexionId: string };

export const flujos = crm.table("flujos", {
  ...comunes(),
  nombre: text().notNull(),
  descripcion: text(),
  objeto: text().notNull(),
  disparador: text().notNull().default("crear"),
  condiciones: jsonb().$type<CondicionFlujo[]>().notNull().default([]),
  acciones: jsonb().$type<AccionFlujo[]>().notNull().default([]),
  activo: boolean().notNull().default(false),
  version: integer().notNull().default(1),
});

export const ejecucionesFlujo = crm.table(
  "ejecuciones_flujo",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    flujoId: uuid().references(() => flujos.id, { onDelete: "cascade" }),
    nombreFlujo: text().notNull(),
    objeto: text().notNull(),
    registroId: uuid(),
    estado: text().notNull(),
    detalle: text(),
    duracionMs: integer(),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.empresaId, t.creadoEn)],
);

export const conexiones = crm.table("conexiones", {
  ...comunes(),
  nombre: text().notNull(),
  conector: text().notNull(),
  url: text(),
  estado: text().notNull().default("sin_configurar"),
  descripcion: text(),
});

// ---------------------------------------------------------------------------
// Análisis
// ---------------------------------------------------------------------------

export interface FiltroInforme {
  campo: string;
  operador: "igual" | "distinto" | "contiene" | "mayor" | "menor";
  valor: string;
}

export const informes = crm.table("informes", {
  ...comunes(),
  nombre: text().notNull(),
  descripcion: text(),
  objeto: text().notNull(),
  agruparPor: text(),
  agregacion: text().notNull().default("conteo"),
  campoAgregado: text(),
  filtros: jsonb().$type<FiltroInforme[]>().notNull().default([]),
  tipoGrafico: text().notNull().default("barras"),
  carpeta: text(),
  favorito: boolean().notNull().default(false),
});

export const paneles = crm.table("paneles", {
  ...comunes(),
  nombre: text().notNull(),
  descripcion: text(),
  informes: jsonb().$type<string[]>().notNull().default([]),
  favorito: boolean().notNull().default(false),
});

// ---------------------------------------------------------------------------
// Sistema. Notificaciones, recientes y preferencias son de un usuario, y cada usuario es de una
// sola empresa: no necesitan `empresaId`.
// ---------------------------------------------------------------------------

export const notificaciones = crm.table(
  "notificaciones",
  {
    id: uuid().primaryKey().defaultRandom(),
    usuarioId: text()
      .notNull()
      .references(() => usuarios.id, { onDelete: "cascade" }),
    titulo: text().notNull(),
    cuerpo: text(),
    enlace: text(),
    leida: boolean().notNull().default(false),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.usuarioId, t.leida)],
);

export const vistosRecientemente = crm.table(
  "vistos_recientemente",
  {
    id: uuid().primaryKey().defaultRandom(),
    usuarioId: text()
      .notNull()
      .references(() => usuarios.id, { onDelete: "cascade" }),
    objeto: text().notNull(),
    registroId: uuid().notNull(),
    vistoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [uniqueIndex().on(t.usuarioId, t.objeto, t.registroId), index().on(t.usuarioId, t.vistoEn)],
);

export interface PreferenciasNavegacion {
  [app: string]: string[];
}

export const preferenciasUsuario = crm.table("preferencias_usuario", {
  usuarioId: text()
    .primaryKey()
    .references(() => usuarios.id, { onDelete: "cascade" }),
  sugerenciasOcultas: jsonb().$type<string[]>().notNull().default([]),
  navegacion: jsonb().$type<PreferenciasNavegacion>().notNull().default({}),
});

export const configuracion = crm.table("configuracion", {
  empresaId: uuid()
    .primaryKey()
    .references(() => empresas.id, { onDelete: "cascade" }),
  nombreEmpresa: text().notNull().default("Mi empresa"),
  moneda: text().notNull().default("COP"),
  pais: text().default("Colombia"),
  marketingActivado: boolean().notNull().default(false),
  /** Qué tipo de empresa es: cambia la navegación, el catálogo, las plantillas y el inicio (src/crm/perfiles.ts). */
  perfil: text().notNull().default("inmobiliaria"),
  /** Cómo se reparten los leads nuevos: «turnos» (uno a cada asesor, en orden) o «manual» (quedan con el dueño). */
  reparto: text().notNull().default("turnos"),
  /** Último asesor que recibió un lead por turnos. */
  repartoUltimoId: text(),
  /** En cuántos minutos debe contactarse un lead nuevo: más allá, se marca como atrasado. */
  slaMinutos: integer().notNull().default(5),
  impuestoPorcentaje: numeric({ precision: 5, scale: 2, mode: "number" }).notNull().default(19),
  /** Los 3 colores de la marca, para el catálogo, las páginas de proyecto y el formulario de match. */
  marcaColores: jsonb().$type<{ primario: string; secundario: string; acento: string }>(),
  /** La tipografía de la marca (una de las de src/crm/catalogo/tipografias.ts, de Google Fonts). Null: la de Machea. */
  marcaFuente: text(),
  /** El logo en el almacén de archivos (src/crm/catalogo/almacen.ts) y su tipo. */
  logoLlave: text(),
  logoTipo: text(),
  /** Va en la dirección pública del catálogo, /c/<slug>; único entre todas las empresas. */
  catalogoSlug: text().unique(),
  /** Lo que la empresa contó en su bienvenida (sitio, CRM que usa hoy, lo que más le complica): src/crm/onboarding/datos.ts. */
  onboarding: jsonb().$type<Record<string, unknown>>(),
  /** Cuándo terminó (o saltó) la bienvenida. Null: todavía no la hace y el CRM se la muestra al entrar. */
  onboardingEn: timestamp({ withTimezone: true, mode: "date" }),
  /** El formulario que sale en la página de cada proyecto (/p/<slug>), de la plantilla «apartamento». */
  formularioProyectoId: uuid().references(() => formularios.id, { onDelete: "set null" }),
  /** Lo que la empresa cambió de las preguntas del formulario de match (src/crm/quiz/preguntas.ts). Null: las de siempre. */
  matchPreguntas: jsonb().$type<Record<string, unknown>>(),
  /** Quién lleva cada canal de Prospección (src/crm/prospeccion/secuencia.ts). Solo la empresa de Machea. */
  prospeccion: jsonb().$type<{ linkedin?: string; correo?: string; llamada?: string }>(),
  /** Lo que el CRM hace solo: referidos, reactivar fríos y resumen diario (src/crm/automatizaciones/ajustes.ts). */
  automatizaciones: jsonb().$type<Record<string, unknown>>(),
  /** Qué parte de cada venta gana la empresa, para el retorno de la pauta: 100 una constructora, ~3 una inmobiliaria. */
  comisionVentas: numeric({ precision: 5, scale: 2, mode: "number" }),
  actualizadoEn: marcaTiempo().notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Catálogo propio de cada tipo de empresa: proyectos (constructoras) e inmuebles (inmobiliarias)
// ---------------------------------------------------------------------------

export const proyectos = crm.table("proyectos", {
  ...comunes(),
  nombre: text().notNull(),
  etapa: text().notNull().default("en_construccion"),
  tipoVivienda: text(),
  ciudad: text(),
  barrio: text(),
  direccion: text(),
  estrato: integer(),
  fechaEntrega: date({ mode: "string" }),
  unidadesTotales: integer(),
  unidadesDisponibles: integer(),
  precioDesde: moneda(),
  precioHasta: moneda(),
  areaDesde: integer(),
  areaHasta: integer(),
  alcobas: text(),
  aplicaSubsidio: boolean().notNull().default(false),
  activo: boolean().notNull().default(true),
  sitioWeb: text(),
  descripcion: text(),
  // Lo que pide el match de Machea y lo que muestra la página del proyecto (src/crm/catalogo/).
  localidad: text(),
  habitaciones: integer().array(),
  banos: integer(),
  amenidades: text().array(),
  operacion: text().notNull().default("venta"),
  /** Va en su página pública /p/<slug>; único entre todas las empresas. */
  slug: text(),
  /** Por qué no entra al match (sin ciudad Bogotá, localidad, precio o segmento), o null si entra. */
  motivoFueraDelMatch: text(),
}, (t) => [uniqueIndex().on(t.slug), index().on(t.empresaId)]);

/** Fotos de cada proyecto, en el orden en que se muestran: la primera es la portada. El archivo vive en el almacén (`llave`). */
export const fotosProyecto = crm.table(
  "fotos_proyecto",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    proyectoId: uuid()
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    orden: integer().notNull().default(0),
    llave: text().notNull(),
    tipo: text().notNull(),
    ancho: integer().notNull(),
    alto: integer().notNull(),
    bytes: integer().notNull(),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.proyectoId), uniqueIndex().on(t.llave)],
);

/**
 * La conexión de cada empresa con Meta: su píxel (dataset) y el token de la API de Conversiones. Con esto el CRM le
 * avisa a Meta qué leads llegaron, se calificaron, agendaron o compraron (src/crm/meta/). El token va CIFRADO.
 */
export const metaConexiones = crm.table("meta_conexiones", {
  empresaId: uuid()
    .primaryKey()
    .references(() => empresas.id, { onDelete: "cascade" }),
  pixelId: text().notNull(),
  /** AES-256-GCM (src/crm/meta/cifrado.ts); nunca se devuelve al navegador. */
  tokenCifrado: text().notNull(),
  /** El «código de prueba» del Administrador de eventos: con él los envíos de prueba no se mezclan con los reales. */
  codigoPrueba: text(),
  activo: boolean().notNull().default(true),
  /** Quién confirmó que el aviso de privacidad de la empresa cubre el envío a Meta, cuándo y con qué texto. */
  avisoPrivacidad: jsonb().$type<{ usuarioId: string; nombre: string; texto: string; en: string }>(),
  /** ¿También van los leads que nadie llenó en un formulario (los que registra el equipo)? */
  incluirRegistrados: boolean().notNull().default(false),
  creadoEn: marcaTiempo().notNull().defaultNow(),
  actualizadoEn: marcaTiempo().notNull().defaultNow(),
  ultimoEnvioEn: marcaTiempo(),
  ultimoError: text(),
});

/**
 * Qué paso del lead manda qué evento a Meta. Las de fábrica viven en src/crm/meta/reglas.ts: aquí solo está lo que la empresa
 * les cambió (`clave`) y las que creó (sin `clave`).
 */
export const metaReglas = crm.table(
  "meta_reglas",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    clave: text(),
    evento: text().notNull(),
    disparador: text().notNull(),
    condicion: text(),
    valorTipo: text().$type<"ninguno" | "fijo" | "importe">().notNull().default("ninguno"),
    valorFijo: moneda(),
    activa: boolean().notNull().default(true),
    creadoEn: marcaTiempo().notNull().defaultNow(),
    actualizadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [uniqueIndex().on(t.empresaId, t.clave)],
);

/** El permiso de Facebook para elegir o crear el píxel. Dura una hora: al elegir el píxel, se borra. */
export const metaCuentas = crm.table("meta_cuentas", {
  empresaId: uuid()
    .primaryKey()
    .references(() => empresas.id, { onDelete: "cascade" }),
  tokenCifrado: text().notNull(),
  venceEn: marcaTiempo().notNull(),
});

/** Bitácora de lo que el CRM le mandó a Meta: sirve para ver qué pasó y para no repetir un evento. */
export const metaEnvios = crm.table(
  "meta_envios",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    candidatoId: uuid().references(() => candidatos.id, { onDelete: "set null" }),
    evento: text().notNull(),
    eventId: text().notNull(),
    estado: text().$type<"ok" | "error" | "prueba">().notNull(),
    detalle: text(),
    creadoEn: marcaTiempo().notNull().defaultNow(),
    /** Cuándo pasó de verdad: un reintento manda esta hora y no la del reintento. */
    momento: marcaTiempo(),
    valor: moneda(),
    intentos: integer().notNull().default(1),
    /** Si falló: cuándo volver a intentarlo. Null: ya salió bien o no se intenta más. */
    proximoIntentoEn: marcaTiempo(),
  },
  (t) => [index().on(t.empresaId, t.creadoEn), index().on(t.candidatoId, t.evento), index().on(t.proximoIntentoEn).where(sql`${t.proximoIntentoEn} is not null`)],
);

// ---------------------------------------------------------------------------
// Canales: por dónde llega cada lead (src/crm/canales/)
// ---------------------------------------------------------------------------

/**
 * Un canal de la empresa: Meta Ads, Metrocuadrado, el WhatsApp de la valla… Los conocidos se crean solos la primera vez
 * que llega un lead por ellos (`clave` = su nombre en el catálogo de tipos.ts); los propios los crea la empresa.
 */
export const canales = crm.table(
  "canales",
  {
    ...comunes(),
    nombre: text().notNull(),
    tipo: text().notNull().default("otro"),
    /** Cuál es en el catálogo (meta_ads, metrocuadrado…). Null: un canal propio de la empresa. */
    clave: text(),
    /** El código que va en sus enlaces (?mc=…) y en el mensaje de WhatsApp: con él no hay que adivinar. */
    codigo: text()
      .notNull()
      .default(sql`substr(md5(gen_random_uuid()::text), 1, 8)`),
    activo: boolean().notNull().default(true),
    /** Celular al que lleva su enlace de WhatsApp, y el mensaje con el que empieza la conversación. */
    whatsapp: text(),
    mensaje: text(),
    notas: text(),
  },
  (t) => [uniqueIndex().on(t.codigo), uniqueIndex().on(t.empresaId, t.clave).where(sql`${t.clave} is not null`)],
);

/** Cada vez que una persona llegó (la primera y las siguientes): de dónde, por qué se sabe y de qué anuncio. */
export const toquesLead = crm.table(
  "toques_lead",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    candidatoId: uuid()
      .notNull()
      .references(() => candidatos.id, { onDelete: "cascade" }),
    canalId: uuid().references(() => canales.id, { onDelete: "set null" }),
    /** Por dónde entró al CRM: el formulario, el webhook, el aviso de un portal… */
    entrada: text().notNull(),
    motivo: text().notNull(),
    campana: text(),
    conjunto: text(),
    anuncio: text(),
    campanaExternaId: text(),
    conjuntoExternoId: text(),
    anuncioExternoId: text(),
    atribucion: jsonb().$type<Record<string, string>>(),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.candidatoId, t.creadoEn), index().on(t.empresaId, t.creadoEn)],
);

/** Clics en los enlaces de un canal, sumados por día: no se guarda nada de quien hizo clic. */
export const clicsCanal = crm.table(
  "clics_canal",
  {
    empresaId: empresa(),
    canalId: uuid()
      .notNull()
      .references(() => canales.id, { onDelete: "cascade" }),
    dia: date({ mode: "string" }).notNull(),
    total: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.canalId, t.dia] }), index().on(t.empresaId, t.dia)],
);

/** Lo que se invirtió en un canal (o en una de sus campañas) entre dos fechas: con esto sale el costo por lead y por cita. */
export const gastosCanal = crm.table(
  "gastos_canal",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    canalId: uuid()
      .notNull()
      .references(() => canales.id, { onDelete: "cascade" }),
    campana: text(),
    desde: date({ mode: "string" }).notNull(),
    hasta: date({ mode: "string" }).notNull(),
    valor: moneda().notNull(),
    // Lo que trae el CSV de Ads Manager (src/crm/canales/pauta.ts). Lo anotado a mano no lo tiene.
    conjunto: text(),
    anuncio: text(),
    campanaExternaId: text(),
    conjuntoExternoId: text(),
    anuncioExternoId: text(),
    impresiones: integer(),
    clics: integer(),
    alcance: integer(),
    origen: text().$type<"manual" | "meta_csv">().notNull().default("manual"),
    creadoPorId: text().references(() => usuarios.id, { onDelete: "set null" }),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.empresaId, t.desde)],
);

/**
 * Lo que pasa en el formulario de match de una empresa (/experiencia con ?fuente=crm, src/crm/quiz/): cada match,
 * lead y llamada pedida. Sirve para los topes por persona (`ipHash`, la misma huella diaria de los formularios) y,
 * en los leads, guarda la autorización que aceptó: la prueba ante la SIC.
 */
export const eventosQuiz = crm.table(
  "eventos_quiz",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    tipo: text().$type<"match" | "lead" | "llamada" | "portal" | "facebook">().notNull(),
    ipHash: text().notNull(),
    candidatoId: uuid().references(() => candidatos.id, { onDelete: "set null" }),
    datos: jsonb().$type<Record<string, unknown>>(),
    consentimiento: jsonb().$type<{ version: string; texto: string; aceptadaEn: string }>(),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.empresaId, t.tipo, t.creadoEn), index().on(t.ipHash, t.creadoEn)],
);

export const inmuebles = crm.table("inmuebles", {
  ...comunes(),
  titulo: text().notNull(),
  codigo: text(),
  operacion: text().notNull().default("venta"),
  tipo: text(),
  estado: text().notNull().default("disponible"),
  ciudad: text(),
  barrio: text(),
  direccion: text(),
  estrato: integer(),
  precio: moneda(),
  administracion: moneda(),
  area: integer(),
  alcobas: integer(),
  banos: integer(),
  parqueaderos: integer(),
  /** Quién es el dueño del inmueble (un contacto). El responsable en Machea es `propietarioId`. */
  duenoContactoId: uuid().references(() => contactos.id, { onDelete: "set null" }),
  sitioWeb: text(),
  descripcion: text(),
});

// ---------------------------------------------------------------------------
// Formularios de la empresa (constructor de formularios): cada uno tiene una página pública y un código para
// incrustarla; lo que se llena entra como lead de la empresa.
// ---------------------------------------------------------------------------

export const formularios = crm.table(
  "formularios",
  {
    ...comunes(),
    nombre: text().notNull(),
    /** Va en la dirección pública /f/<slug>; es único entre todas las empresas. */
    slug: text().notNull(),
    estado: text().notNull().default("borrador"),
    /** Campos, marca, textos y consentimiento (src/crm/formularios/tipos.ts). */
    config: jsonb().$type<Record<string, unknown>>().notNull(),
  },
  (t) => [uniqueIndex().on(t.slug), index().on(t.empresaId)],
);

/** Cada envío, con lo que contestó y la prueba del consentimiento. La IP solo se guarda como huella (hash). */
export const enviosFormulario = crm.table(
  "envios_formulario",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    formularioId: uuid()
      .notNull()
      .references(() => formularios.id, { onDelete: "cascade" }),
    candidatoId: uuid().references(() => candidatos.id, { onDelete: "set null" }),
    respuestas: jsonb().$type<{ clave: string; etiqueta: string; valor: string }[]>().notNull(),
    consentimiento: jsonb().$type<Record<string, unknown>>(),
    ipHash: text(),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.formularioId, t.creadoEn), index().on(t.ipHash, t.creadoEn)],
);

// ---------------------------------------------------------------------------
// Leads de Machea (design/crm/PLAN.md, fase 4)
// ---------------------------------------------------------------------------

/**
 * De qué le llegan leads a cada empresa: su formulario con marca (`marca`, el ?marca= del formulario) o sus
 * proyectos (`constructora` / `inmobiliaria`, el dueño que guarda public.solicitudes_llamada). Lo administra
 * Machea en /admin, nunca la empresa: si no, una empresa podría reclamar los leads de otra.
 */
export const empresaFuentes = crm.table(
  "empresa_fuentes",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    tipo: text().notNull(),
    slug: text().notNull(),
    creadaEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [uniqueIndex().on(t.tipo, t.slug), index().on(t.empresaId)],
);

/**
 * Bandeja de entrada: los triggers de la base de Machea (supabase/migrations/*_crm_ingesta.sql) dejan aquí lo
 * que le corresponde a cada empresa, y el CRM lo convierte en candidatos y actividades (ingesta.ts).
 */
export const bandejaLeads = crm.table(
  "bandeja_leads",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    empresaId: empresa(),
    origen: text().notNull(),
    origenId: text().notNull(),
    datos: jsonb().$type<Record<string, unknown>>().notNull(),
    creadoEn: marcaTiempo().notNull().defaultNow(),
    tomadoEn: marcaTiempo(),
    procesadoEn: marcaTiempo(),
    intentos: integer().notNull().default(0),
    error: text(),
  },
  (t) => [
    uniqueIndex().on(t.empresaId, t.origen, t.origenId),
    index().on(t.empresaId, t.procesadoEn),
  ],
);

/** Qué candidato es cada persona de Machea dentro de una empresa (una persona puede estar en dos empresas). */
export const leadsMachea = crm.table(
  "leads_machea",
  {
    empresaId: empresa(),
    telefonoDigitos: text().notNull(),
    candidatoId: uuid()
      .notNull()
      .references(() => candidatos.id, { onDelete: "cascade" }),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.empresaId, t.telefonoDigitos] })],
);

// ---------------------------------------------------------------------------
// Conexiones externas (src/crm/conexiones/): otros CRMs, Facebook y Claude (MCP)
// ---------------------------------------------------------------------------

export interface ConteoConexion {
  leidos: number;
  nuevos: number;
  /** Ya estaban en Machea (por su teléfono o su correo): se enlazan y se les completa lo que les faltaba. */
  yaEstaban: number;
  actualizados: number;
  sinDatos: number;
}

/**
 * El CRM que una empresa ya usaba, para traer sus contactos y mantenerlos al día. Una por proveedor. No es la tabla
 * `conexiones` (esa es de los flujos de automatización).
 */
export const conexionesExternas = crm.table(
  "conexiones_externas",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    proveedor: text().notNull(),
    /** JSON con las claves, CIFRADO (src/crm/meta/cifrado.ts). Nunca vuelve al navegador. */
    credenciales: text().notNull(),
    /** «quitada»: sin claves. La fila se queda con sus enlaces y la autorización declarada, que es la prueba de por qué se tienen esos datos. */
    estado: text().$type<"activa" | "pausada" | "error" | "quitada">().notNull().default("activa"),
    /** Traer lo nuevo cada pocas horas, además de la primera carga. */
    alDia: boolean().notNull().default(true),
    /** Por dónde va la carga en curso. Null: no hay ninguna a medias. */
    cursor: text(),
    enCurso: jsonb().$type<ConteoConexion>(),
    /** Cuántos contactos dice el otro CRM que tiene, si lo dice. */
    total: integer(),
    ultimoResultado: jsonb().$type<ConteoConexion>(),
    ultimaEn: marcaTiempo(),
    proximaEn: marcaTiempo(),
    ultimoError: text(),
    /** Candado: dos cargas a la vez de la misma conexión crearían personas repetidas. */
    ocupadaHasta: marcaTiempo(),
    /** Quién declaró que esas personas autorizaron a la empresa a contactarlas, con qué texto y cuándo (Ley 1581). */
    autorizacion: jsonb().$type<{ usuarioId: string; nombre: string; texto: string; en: string }>().notNull(),
    creadoEn: marcaTiempo().notNull().defaultNow(),
    actualizadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [uniqueIndex().on(t.empresaId, t.proveedor), index().on(t.proximaEn).where(sql`${t.proximaEn} is not null`)],
);

/** Qué contacto del otro CRM es cuál lead de aquí: con esto una segunda carga no repite a nadie. */
export const contactosExternos = crm.table(
  "contactos_externos",
  {
    conexionId: uuid()
      .notNull()
      .references(() => conexionesExternas.id, { onDelete: "cascade" }),
    externoId: text().notNull(),
    empresaId: empresa(),
    /** Null: el equipo borró ese lead. No se vuelve a crear. */
    candidatoId: uuid().references(() => candidatos.id, { onDelete: "set null" }),
    huella: text().notNull(),
    actualizadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.conexionId, t.externoId] }), index().on(t.candidatoId)],
);

/** Una página de Facebook conectada con el botón: sus formularios instantáneos entran al CRM en el momento. */
export const facebookPaginas = crm.table(
  "facebook_paginas",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    /** Una página solo puede mandarle leads a una empresa. */
    paginaId: text().notNull().unique(),
    nombre: text().notNull(),
    tokenCifrado: text().notNull(),
    activa: boolean().notNull().default(false),
    conectadaPorId: text().references(() => usuarios.id, { onDelete: "set null" }),
    ultimoLeadEn: marcaTiempo(),
    ultimoError: text(),
    creadoEn: marcaTiempo().notNull().defaultNow(),
    actualizadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.empresaId)],
);

/** Los avisos de Meta («hay un lead nuevo»): primero se anotan y luego se busca el lead, para no perder ninguno. */
export const facebookLeads = crm.table(
  "facebook_leads",
  {
    leadgenId: text().primaryKey(),
    empresaId: empresa(),
    paginaId: text().notNull(),
    formularioId: text(),
    anuncioId: text(),
    estado: text().$type<"pendiente" | "listo" | "error" | "descartado">().notNull().default("pendiente"),
    intentos: integer().notNull().default(0),
    proximoIntentoEn: marcaTiempo(),
    detalle: text(),
    candidatoId: uuid().references(() => candidatos.id, { onDelete: "set null" }),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.empresaId, t.creadoEn), index().on(t.proximoIntentoEn).where(sql`${t.proximoIntentoEn} is not null`)],
);

/** Una persona que conectó su Claude con el CRM (src/crm/mcp/). Quitarla corta el acceso de inmediato. */
export const mcpAccesos = crm.table(
  "mcp_accesos",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    usuarioId: text()
      .notNull()
      .references(() => usuarios.id, { onDelete: "cascade" }),
    cliente: text().notNull(),
    clienteHash: text().notNull(),
    escribir: boolean().notNull().default(false),
    creadoEn: marcaTiempo().notNull().defaultNow(),
    ultimoUsoEn: marcaTiempo(),
    revocadoEn: marcaTiempo(),
  },
  (t) => [index().on(t.empresaId, t.usuarioId)],
);

/** Los códigos y tokens de esas conexiones. Solo su SHA-256: con una copia de la base nadie puede entrar. */
export const mcpTokens = crm.table(
  "mcp_tokens",
  {
    hash: text().primaryKey(),
    empresaId: empresa(),
    accesoId: uuid()
      .notNull()
      .references(() => mcpAccesos.id, { onDelete: "cascade" }),
    tipo: text().$type<"codigo" | "acceso" | "refresco">().notNull(),
    /** Solo del código: a dónde se manda y el reto PKCE que debe cumplir quien lo canjee. */
    redirigeA: text(),
    reto: text(),
    venceEn: marcaTiempo().notNull(),
    usadoEn: marcaTiempo(),
  },
  (t) => [index().on(t.accesoId), index().on(t.venceEn)],
);

/** Lo que se hizo desde Claude: quién, qué y cuándo. */
export const mcpAcciones = crm.table(
  "mcp_acciones",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    usuarioId: text().references(() => usuarios.id, { onDelete: "set null" }),
    accesoId: uuid().references(() => mcpAccesos.id, { onDelete: "set null" }),
    herramienta: text().notNull(),
    detalle: text(),
    ok: boolean().notNull().default(true),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.empresaId, t.creadoEn), index().on(t.accesoId, t.creadoEn)],
);

// ---------------------------------------------------------------------------
// Prospección: las empresas que Machea quiere de clientes, antes de que respondan. Van aparte de los leads (`candidatos`) para
// que no cuenten como leads que llegaron ni en el tiempo de respuesta: pasan a leads cuando agendan una demo.
// ---------------------------------------------------------------------------

export const prospectos = crm.table(
  "prospectos",
  {
    ...comunes(),
    nombre: text().notNull(),
    /** El nombre sin tildes ni «S.A.S.», para no repetir empresas al importar. */
    clave: text().notNull(),
    tipo: text().notNull().default("inmobiliaria"),
    ciudad: text(),
    sitioWeb: text(),
    dominio: text(),
    linkedin: text(),
    telefonos: jsonb().$type<string[]>().notNull().default([]),
    correos: jsonb().$type<string[]>().notNull().default([]),
    /** A, B o C. */
    prioridad: text().notNull().default("C"),
    puntaje: integer(),
    porque: text(),
    proyecto: text(),
    notas: text(),
    /** De qué lista salió: hay que poder decirlo si alguien pregunta de dónde tenemos sus datos. */
    fuente: text(),
    /** sin_empezar, en_secuencia, respondio, demo, sin_respuesta, no_interesa (src/crm/prospeccion/secuencia.ts). */
    estado: text().notNull().default("sin_empezar"),
    /** En qué paso de la secuencia va, y qué día toca. */
    paso: integer().notNull().default(0),
    proximoEn: date({ mode: "string" }),
    ultimoContactoEn: marcaTiempo(),
    /** Pidieron que no los contacten: se bloquean todos los canales. */
    noContactar: boolean().notNull().default(false),
    /** Desde cuándo la llamada le toca a Camila (está en su cola): nadie más la llama. */
    conCamilaEn: marcaTiempo(),
    /** El lead en que se convirtió. */
    candidatoId: uuid().references(() => candidatos.id, { onDelete: "set null" }),
    /** El icono de su página, en base64 (WebP pequeño), y cuándo se buscó. */
    logo: text(),
    logoBuscadoEn: marcaTiempo(),
  },
  (t) => [uniqueIndex().on(t.empresaId, t.clave), index().on(t.empresaId, t.proximoEn), index().on(t.empresaId, t.propietarioId)],
);

export const prospectoPersonas = crm.table(
  "prospecto_personas",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    prospectoId: uuid()
      .notNull()
      .references(() => prospectos.id, { onDelete: "cascade" }),
    nombre: text().notNull(),
    cargo: text(),
    correo: text(),
    telefono: text(),
    linkedin: text(),
    fuente: text(),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.prospectoId)],
);

/** Cada contacto con una empresa, por el canal que sea: todo el historial en un solo lugar. */
export const prospectoContactos = crm.table(
  "prospecto_contactos",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    prospectoId: uuid()
      .notNull()
      .references(() => prospectos.id, { onDelete: "cascade" }),
    usuarioId: text().references(() => usuarios.id, { onDelete: "set null" }),
    canal: text().notNull(),
    resultado: text().notNull(),
    nota: text(),
    /** Cómo estaba la empresa antes, para poder deshacer. */
    antes: jsonb().$type<Record<string, unknown>>(),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [index().on(t.prospectoId, t.creadoEn), index().on(t.empresaId, t.creadoEn)],
);

/**
 * Lo que gasta créditos y no deja otro rastro en la base (por ejemplo, las respuestas de la IA). Las llamadas, los WhatsApp y las
 * automatizaciones no van aquí: se cuentan de donde ya están (src/crm/creditos/datos.ts). `referencia` evita cobrar dos veces lo mismo.
 */
export const consumosCredito = crm.table(
  "consumos_credito",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: empresa(),
    usuarioId: text().references(() => usuarios.id, { onDelete: "set null" }),
    tipo: text().notNull(),
    referencia: text().notNull(),
    creditos: integer().notNull(),
    detalle: text(),
    creadoEn: marcaTiempo().notNull().defaultNow(),
  },
  (t) => [uniqueIndex().on(t.empresaId, t.tipo, t.referencia), index().on(t.empresaId, t.creadoEn)],
);

// ---------------------------------------------------------------------------
// Contrato de tratamiento de datos firmado por cada empresa (src/crm/contrato). Una fila por intento; al firmarse queda fija: un
// disparador de la migración 0017 impide cambiarla o borrarla. Por eso no se borra en cascada con la empresa.
// ---------------------------------------------------------------------------

export const contratos = crm.table(
  "contratos",
  {
    id: uuid().primaryKey().defaultRandom(),
    empresaId: uuid().notNull().references(() => empresas.id, { onDelete: "restrict" }),
    /** Sin llave foránea a propósito: es evidencia, y debe sobrevivir a que la persona salga del equipo. */
    usuarioId: text(),
    version: text().notNull(),
    razonSocial: text().notNull(),
    firmante: text().notNull(),
    /** El texto exacto que se leyó, con los datos de la empresa. */
    texto: text().notNull(),
    /** La firma dibujada (PNG en base64). */
    firma: text().notNull(),
    correo: text().notNull(),
    codigoHash: text().notNull(),
    codigoVenceEn: marcaTiempo().notNull(),
    intentos: integer().notNull().default(0),
    creadoEn: marcaTiempo().notNull().defaultNow(),
    firmadoEn: marcaTiempo(),
    ip: text(),
    navegador: text(),
    /** SHA-256 de todo lo anterior (src/crm/contrato/firma.ts). */
    huella: text(),
  },
  (t) => [uniqueIndex().on(t.empresaId, t.version).where(sql`${t.firmadoEn} is not null`), index().on(t.empresaId, t.creadoEn)],
);
