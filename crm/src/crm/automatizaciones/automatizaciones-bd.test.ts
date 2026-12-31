import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";

// Referidos tras la venta, reactivación diaria de leads fríos y resumen del día, contra la base.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-diario-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
process.env.AUTH_SECRET = "secreto-de-prueba-0123456789abcdef";
delete process.env.DATABASE_URL;

const A = "b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2";
const B = "c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3";
const DUENA = { id: "u-duena", nombre: "Dueña", email: "duena@prueba.example", rol: "admin" as const, empresaId: A };
const ASESOR = { id: "u-asesor", nombre: "Asesor", email: "asesor@prueba.example", rol: "asesor" as const, empresaId: A };
const MARTES = new Date("2027-01-12T13:00:00Z"); // 8:00 a. m. en Colombia
const MIERCOLES = new Date("2027-01-13T13:00:00Z");

type Modulos = {
  bd: typeof import("@/db/cliente").bd;
  e: typeof import("@/db/esquema");
  repo: typeof import("../servidor/repositorio");
  diario: typeof import("./diario");
  lead: typeof import("../formularios/lead");
  validar: typeof import("../formularios/validar");
  plantillas: typeof import("../formularios/plantillas");
  conEmpresa: typeof import("@/db/contexto").conEmpresa;
  drizzle: typeof import("drizzle-orm");
};
let m: Modulos;

before(async () => {
  const [{ bd }, e, repo, diario, lead, validar, plantillas, { conEmpresa }, drizzle, { inicializarOrganizacion }] = await Promise.all([
    import("@/db/cliente"),
    import("@/db/esquema"),
    import("../servidor/repositorio"),
    import("./diario"),
    import("../formularios/lead"),
    import("../formularios/validar"),
    import("../formularios/plantillas"),
    import("@/db/contexto"),
    import("drizzle-orm"),
    import("../servidor/inicializar"),
  ]);
  m = { bd, e, repo, diario, lead, validar, plantillas, conEmpresa, drizzle };
  const db = await bd();
  await db.insert(e.empresas).values([{ id: A, nombre: "Aurora" }, { id: B, nombre: "Boreal" }]);
  await db.insert(e.usuarios).values({ id: DUENA.id, empresaId: A, name: DUENA.nombre, email: DUENA.email, rol: "admin", emailVerified: true });
  await db.insert(e.usuarios).values({ id: ASESOR.id, empresaId: A, name: ASESOR.nombre, email: ASESOR.email, rol: "asesor", recibeLeads: true, emailVerified: true });
  await inicializarOrganizacion(DUENA.id, A, "Aurora");
});

after(() => rmSync(carpeta, { recursive: true, force: true }));

const en = <T,>(f: () => Promise<T>) => m.conEmpresa(A, f, DUENA);

async function ajustar(valor: Record<string, unknown>) {
  const db = await m.bd();
  await db.update(m.e.configuracion).set({ automatizaciones: valor }).where(m.drizzle.eq(m.e.configuracion.empresaId, A));
}

async function tareasCon(prefijo: string) {
  const db = await m.bd();
  return (await db.select().from(m.e.tareas)).filter((t) => t.asunto.startsWith(prefijo));
}

async function avisosDe(usuarioId: string) {
  const db = await m.bd();
  return db.select().from(m.e.notificaciones).where(m.drizzle.eq(m.e.notificaciones.usuarioId, usuarioId));
}

/** Un lead que compró: su oportunidad queda ligada a él, como cuando se convierte. */
async function venta(nombre: string) {
  const id = await en(() => m.repo.crear("candidatos", { nombre, apellidos: "Gómez", compania: "Particular", telefono: "3001112233", propietarioId: ASESOR.id }, DUENA.id));
  const oportunidad = await en(() => m.repo.crear("oportunidades", { nombre: `Apartamento de ${nombre}`, fechaCierre: "2027-03-01", etapa: "negociacion", categoriaPrevision: "pipeline", propietarioId: ASESOR.id }, DUENA.id));
  const db = await m.bd();
  await db.update(m.e.candidatos).set({ convertido: true, oportunidadConvertidaId: oportunidad }).where(m.drizzle.eq(m.e.candidatos.id, id));
  return { id, oportunidad };
}

const cerrar = (oportunidad: string) => en(() => m.repo.actualizar("oportunidades", oportunidad, { etapa: "cerrada_ganada" }, DUENA.id));

async function llenar(digitos: string, atribucion: Record<string, string>) {
  const { config } = m.plantillas.plantillaFormulario("apartamento", "Aurora");
  const v = m.validar.validarEnvio(config, { nombre: "Nueva Persona", telefono: digitos, correo: "nueva@prueba.example" }, true);
  assert.ok(v.errores === null, JSON.stringify(v.errores));
  const { candidatoId } = await en(() => m.lead.guardarLead(A, v.envio, "Página de un proyecto", { entrada: "formulario", atribucion }));
  const db = await m.bd();
  const [c] = await db.select().from(m.e.candidatos).where(m.drizzle.eq(m.e.candidatos.id, candidatoId));
  return c!;
}

let comprador = "";

test("al cerrar una venta queda la tarea de pedir referidos, con el enlace listo, una sola vez", async () => {
  const v = await venta("Marta");
  comprador = v.id;
  await cerrar(v.oportunidad);
  const [t, ...otras] = await tareasCon("Pedir referidos");
  assert.equal(otras.length, 0);
  assert.equal(t!.asunto, "Pedir referidos a Marta Gómez");
  assert.equal(t!.propietarioId, ASESOR.id);
  assert.match(t!.comentarios ?? "", new RegExp(`utm_source=referido&utm_content=${comprador}`));

  await en(() => m.repo.actualizar("oportunidades", v.oportunidad, { etapa: "negociacion" }, DUENA.id));
  await cerrar(v.oportunidad);
  assert.equal((await tareasCon("Pedir referidos")).length, 1);
});

test("con referidos apagado no se crea nada", async () => {
  await ajustar({ referidos: { activo: false } });
  await cerrar((await venta("Pedro")).oportunidad);
  assert.equal((await tareasCon("Pedir referidos")).length, 1);
  await ajustar({});
});

test("quien llega por el enlace queda como referido de esa persona y su asesor se entera", async () => {
  const c = await llenar("3105550001", { utm_source: "referido", utm_content: comprador });
  assert.equal(c.origen, "referencia_externa");
  assert.match(c.descripcion ?? "", /Lo refirió Marta Gómez\./);
  assert.ok((await avisosDe(ASESOR.id)).some((n) => n.titulo === "Marta Gómez te refirió a Nueva Persona"));
});

test("un enlace de referido con una persona de otra empresa no dice nada de ella", async () => {
  const db = await m.bd();
  const [ajeno] = await db.insert(m.e.candidatos).values({ empresaId: B, apellidos: "Secreta", compania: "x" }).returning();
  const c = await llenar("3105550002", { utm_source: "referido", utm_content: ajeno!.id });
  assert.doesNotMatch(c.descripcion ?? "", /Secreta|Lo refirió/);
  assert.equal(c.origen, "formulario_empresa");
});

test("reactivar solo: crea las llamadas una vez al día, y nunca un domingo", async () => {
  const db = await m.bd();
  const hace = new Date("2026-06-01T12:00:00Z");
  await db.insert(m.e.candidatos).values(
    ["Uno", "Dos", "Tres"].map((n, i) => ({ empresaId: A, nombre: n, apellidos: "Frío", compania: "x", telefono: `30022200${i}0`, propietarioId: ASESOR.id, creadoEn: hace })),
  );
  await ajustar({ resumen: { activo: false }, reactivar: { activo: true, dias: 90, porDia: 2, autorizadoPor: DUENA.id, autorizadoEn: "2027-01-02" } });

  await m.diario.correrDiarias(new Date("2027-01-10T15:00:00Z"));
  assert.equal((await tareasCon("Reactivar a")).length, 0);

  await m.diario.correrDiarias(MARTES);
  const tareas = await tareasCon("Reactivar a");
  assert.equal(tareas.length, 2);
  assert.match(tareas[0]!.comentarios ?? "", /Autorización declarada por Dueña el 2027-01-02/);

  await m.diario.correrDiarias(MARTES);
  assert.equal((await tareasCon("Reactivar a")).length, 2, "el mismo día no se repite");
  await m.diario.correrDiarias(MIERCOLES);
  assert.equal((await tareasCon("Reactivar a")).length, 3);
});

test("el resumen del día llega a cada quien con lo suyo, y una vez", async () => {
  const db = await m.bd();
  await db.delete(m.e.notificaciones);
  await ajustar({ resumen: { activo: true } });
  const jueves = new Date("2027-01-14T13:00:00Z");
  await m.diario.correrDiarias(jueves);
  await m.diario.correrDiarias(jueves);

  const delAsesor = (await avisosDe(ASESOR.id)).filter((n) => n.titulo === "Tu día de hoy");
  assert.equal(delAsesor.length, 1);
  assert.match(delAsesor[0]!.cuerpo ?? "", /sin contactar/);
  assert.match(delAsesor[0]!.cuerpo ?? "", /tareas? atrasadas?|tareas? para hoy/);
  const delaDuena = (await avisosDe(DUENA.id)).filter((n) => n.titulo === "Resumen del equipo");
  assert.equal(delaDuena.length, 1);
});

test("la tarea de referidos trae su WhatsApp con el mensaje y el enlace ya escritos", async () => {
  const { whatsappDeTareas } = await import("./referidos");
  const [t] = await tareasCon("Pedir referidos a Marta");
  const url = new URL((await whatsappDeTareas(A, [t!.id]))[t!.id]!);
  assert.equal(url.origin + url.pathname, "https://wa.me/573001112233");
  assert.match(url.searchParams.get("text") ?? "", /^¡Hola Marta!.*utm_source=referido/);
  assert.deepEqual(await whatsappDeTareas(B, [t!.id]), {}); // otra empresa no la ve

  const db = await m.bd();
  const noContactar = (v: boolean) => db.update(m.e.candidatos).set({ noContactar: v }).where(m.drizzle.eq(m.e.candidatos.id, comprador));
  await noContactar(true);
  assert.deepEqual(await whatsappDeTareas(A, [t!.id]), {});
  await noContactar(false);
});
