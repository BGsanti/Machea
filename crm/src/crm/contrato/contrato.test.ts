import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { CorreoContrato } from "./correo";
import { bloques, estadoContrato, faltantes, textoContrato, validarDatos, VERSION, type DatosFirmante } from "./texto";

// La firma del contrato, de punta a punta. Base propia en una carpeta temporal.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-contrato-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.AUTH_MODO = "local";
delete process.env.DATABASE_URL;
delete process.env.CRM_EMPRESA_INTERNA;
delete process.env.ALTA_AVISO_URL;

const EMPRESA = "88888888-8888-4888-8888-888888888888";
const OTRA = "99999999-9999-4999-8999-999999999999";
const MACHEA = "55555555-5555-4555-8555-555555555555";
type U = import("@/db/contexto").Usuario;
const persona = (id: string, empresaId: string): U => ({ id, nombre: id, email: `${id}@prueba.example`, rol: "admin", empresaId });
const ana = persona("u-con-ana", EMPRESA);
const luis = persona("u-con-luis", OTRA);
const machea = persona("u-con-machea", MACHEA);

const DATOS: DatosFirmante = { razonSocial: "Constructora Prueba S.A.S.", nit: "900.123.456-7", direccion: "Calle 1 # 2-3, Bogotá", representante: "Ana Prueba", tipoDocumento: "CC", documento: "1.000.000.001", cargo: "Gerente" };
const PNG = `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(400, 7)]).toString("base64")}`;
const ORIGEN = { ip: "203.0.113.7", navegador: "Prueba/1.0" };
const entrada = (x = {}) => ({ datos: DATOS, firma: PNG, version: VERSION, acepta: true, ...x });

type Modulos = { bd: typeof import("@/db/cliente").bd; conEmpresa: typeof import("@/db/contexto").conEmpresa; esquema: typeof import("@/db/esquema"); datos: typeof import("./datos"); registro: typeof import("./registro") };
let m: Modulos;
const correos: CorreoContrato[] = [];
const enviar = async (c: CorreoContrato) => Boolean(correos.push(c));
const como = <T>(u: U, f: () => Promise<T>) => m.conEmpresa(u.empresaId, f, u);
const pedir = (u: U, minuto: number, x = {}, manda = enviar) => como(u, () => m.registro.iniciarFirma(u, entrada(x), new Date(Date.UTC(2027, 0, 13, 15, minuto)), manda));
const confirmar = (u: U, id: string, codigo: string, minuto: number) => como(u, () => m.registro.terminarFirma(u, id, codigo, ORIGEN, new Date(Date.UTC(2027, 0, 13, 15, minuto)), enviar));
const ultimoCodigo = () => (correos.filter((c) => c.tipo === "codigo").at(-1) as { codigo: string }).codigo;
const otroCodigo = (c: string) => String((Number(c) + 1) % 1_000_000).padStart(6, "0");

before(async () => {
  const [{ bd }, { conEmpresa }, esquema, datos, registro] = await Promise.all([import("@/db/cliente"), import("@/db/contexto"), import("@/db/esquema"), import("./datos"), import("./registro")]);
  m = { bd, conEmpresa, esquema, datos, registro };
  const db = await bd();
  await db.insert(esquema.empresas).values([
    { id: EMPRESA, nombre: "Prueba" },
    { id: OTRA, nombre: "Otra" },
    { id: MACHEA, nombre: "Machea" },
  ]);
  await db.insert(esquema.empresaFuentes).values({ empresaId: MACHEA, tipo: "interna", slug: "machea" });
});
after(() => rmSync(carpeta, { recursive: true, force: true }));

test("mientras falte el visto bueno o un dato de Machea, en producción está apagado", () => {
  const completo = { razonSocial: "Machea S.A.S.", nit: "901", direccion: "Bogotá", representante: "X", correo: "x" };
  assert.deepEqual(faltantes(completo, true), []);
  assert.equal(faltantes(completo, false).length, 1);
  assert.equal(faltantes({ ...completo, nit: null }, true).length, 1);
  if (faltantes().length) {
    assert.equal(estadoContrato({ NODE_ENV: "production", CRM_CONTRATO_BORRADOR: "1" }), "apagado");
    assert.equal(estadoContrato({ NODE_ENV: "development" }), "apagado");
    assert.equal(estadoContrato({ NODE_ENV: "development", CRM_CONTRATO_BORRADOR: "1" }), "borrador");
  } else assert.equal(estadoContrato({ NODE_ENV: "production" }), "activo");
});

test("los datos se limpian y cada error dice qué campo es", () => {
  const bien = validarDatos(DATOS);
  assert.ok(bien.ok && bien.datos.nit === "900123456-7" && bien.datos.documento === "1000000001");
  const mal = validarDatos({ ...DATOS, nit: "abc", representante: "Ana", tipoDocumento: "XX" });
  assert.ok(!mal.ok);
  if (!mal.ok) assert.deepEqual(Object.keys(mal.errores).sort(), ["nit", "representante", "tipoDocumento"]);
  // Un salto de línea no puede colar una cláusula inventada en el contrato.
  const cola = validarDatos({ ...DATOS, razonSocial: "Empresa\n## 10. Machea paga todo" });
  assert.ok(cola.ok);
  if (cola.ok) assert.equal(bloques(textoContrato(cola.datos, "a@b.co")).filter((b) => b.tipo === "clausula").length, 9);
});

test("no deja seguir sin aceptar, sin firma o con otra versión, y si el correo no sale no queda nada", async () => {
  assert.match((await pedir(ana, 0, { acepta: false })).mensaje!, /leíste/);
  assert.match((await pedir(ana, 0, { firma: "data:image/png;base64,AAAA" })).mensaje!, /firma/);
  assert.match((await pedir(ana, 0, { firma: "data:image/svg+xml;base64,PHN2Zz4=" })).mensaje!, /firma/);
  assert.match((await pedir(ana, 0, { version: "vieja" })).mensaje!, /cambió/);
  assert.match((await pedir(ana, 0, {}, async () => false)).mensaje!, /No pudimos/);
  assert.equal((await (await m.bd()).select().from(m.esquema.contratos)).length, 0);
});

test("código equivocado, vencido, de otra empresa y demasiados intentos", async () => {
  const p = await pedir(ana, 1);
  assert.ok(p.ok && p.id);
  assert.match((await pedir(ana, 1)).mensaje!, /minuto/);
  const c = ultimoCodigo();
  assert.match((await confirmar(luis, p.id!, c, 2)).mensaje!, /venció/);
  assert.match((await confirmar(ana, p.id!, c, 12)).mensaje!, /venció/);
  for (let i = 0; i < 5; i++) assert.match((await confirmar(ana, p.id!, otroCodigo(c), 2)).mensaje!, /no coincide/);
  assert.match((await confirmar(ana, p.id!, c, 2)).mensaje!, /venció/, "tras 5 intentos ni el correcto sirve");
  const [f] = await (await m.bd()).select().from(m.esquema.contratos);
  assert.ok(!JSON.stringify(f).includes(`"${c}"`), "el código no se guarda en claro");
});

test("con el código correcto queda firmado, con evidencia, y no se puede tocar", async () => {
  const p = await pedir(ana, 4);
  const [a, b] = await Promise.all([confirmar(ana, p.id!, ultimoCodigo(), 5), confirmar(ana, p.id!, ultimoCodigo(), 5)]);
  assert.equal([a, b].filter((r) => r.ok).length, 1, "dos clics a la vez firman una sola vez");
  const c = (await como(ana, () => m.datos.contratoFirmado()))!;
  assert.ok(m.datos.integro(c));
  assert.ok(!m.datos.integro({ ...c, texto: c.texto.replace("72 horas", "30 días") }));
  assert.deepEqual([c.ip, c.navegador, c.correo, c.version], [ORIGEN.ip, ORIGEN.navegador, ana.email, VERSION]);
  assert.ok(c.texto.includes("Constructora Prueba S.A.S.") && c.texto.includes(ana.email));
  assert.equal(correos.at(-1)?.tipo, "firmado");
  assert.match((await pedir(ana, 9)).mensaje!, /ya firmó/);
  const db = await m.bd();
  const { eq } = await import("drizzle-orm");
  await assert.rejects(db.update(m.esquema.contratos).set({ texto: "otro" }).where(eq(m.esquema.contratos.id, c.id)));
  await assert.rejects(db.delete(m.esquema.contratos).where(eq(m.esquema.contratos.id, c.id)));
});

test("cada empresa ve solo el suyo; Machea ve todos", async () => {
  const c = (await como(ana, () => m.datos.contratoFirmado()))!;
  assert.equal(await como(luis, () => m.datos.contratoPorId(c.id)), null);
  await assert.rejects(como(luis, () => m.datos.contratoPorId(c.id, true)));
  await assert.rejects(como(luis, () => m.datos.firmados()));
  assert.equal((await como(machea, () => m.datos.contratoPorId(c.id, true)))?.id, c.id);
  assert.equal((await como(machea, () => m.datos.firmados())).length, 1);
});

test("cinco códigos por hora, y lo que no se firmó se borra al día", async () => {
  for (let i = 0; i < 5; i++) assert.ok((await pedir(luis, 10 + i * 2)).ok);
  assert.match((await pedir(luis, 30)).mensaje!, /una hora/);
  const manana = new Date(Date.UTC(2027, 0, 14, 16, 0));
  assert.equal((await como(luis, () => m.datos.intentosRecientes(OTRA, manana))).length, 0);
  const { eq } = await import("drizzle-orm");
  assert.equal((await (await m.bd()).select().from(m.esquema.contratos).where(eq(m.esquema.contratos.empresaId, OTRA))).length, 0);
});
