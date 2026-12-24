/**
 * Datos de carga para probar el CRM al límite, SOLO en local (PGlite): miles de leads repartidos en 90 días, un equipo,
 * llamadas, citas y nombres difíciles (muy largos, con HTML, emojis, sin nombre, sin teléfono).
 *
 *   CRM_PGLITE_DIR=<carpeta> pnpm exec tsx scripts/sembrar-carga.ts [cantidad]
 *
 * Con el servidor apagado: PGlite solo admite un proceso por carpeta. Se niega a correr si hay DATABASE_URL.
 */
import { eq, sql } from "drizzle-orm";
import { bd } from "../src/db/cliente";
import { candidatos, empresas, eventos, tareas, usuarios } from "../src/db/esquema";

if (process.env.DATABASE_URL) throw new Error("Este script es solo para la base local: quite DATABASE_URL.");

const cantidad = Number(process.argv[2]) || 3000;
let semilla = 7;
const azar = () => ((semilla = (semilla * 16807) % 2147483647) - 1) / 2147483646;
const uno = <T,>(l: readonly T[]): T => l[Math.floor(azar() * l.length)]!;
const nombres = ["Camila", "Andrés", "Juliana", "Mateo", "Luisa", "Felipe", "Natalia", "Óscar", "Paula", "Esteban", "Gabriela", "Iván"];
const apellidos = ["Gómez", "Rodríguez", "Ñáñez", "Pérez", "Castaño", "Restrepo", "Muñoz", "Cárdenas", "Duarte", "Beltrán", "Acosta", "Zuluaga"];
const intereses = ["Torres de Chapinero", "Parque Fontibón", "Altos del Poblado"];
const raros = [
  { nombre: "María Alejandra del Pilar de los Ángeles", apellidos: "Fernández de Córdoba y Rodríguez-Villamizar de la Espriella" },
  { nombre: "<script>alert(1)</script>", apellidos: "<b>Prueba</b>" },
  { nombre: "🏠🔥", apellidos: "Emoji 👩‍👩‍👧" },
  { nombre: null, apellidos: "(sin apellido)" },
  { nombre: "Supercalifragilisticoespialidosoooooooooooooooooooooooooooooooooooo", apellidos: "X" },
  { nombre: "O'Brien; DROP TABLE", apellidos: "%_\\" },
];

const db = await bd();
const [empresa] = await db.select().from(empresas).limit(1);
if (!empresa) throw new Error("Primero cree la cuenta de administrador en /login.");
const equipo = ["Rafael Asesor", "Diana Asesora", "Jorge Asesor", "Mónica Gerente"].map((name, i) => ({
  id: `carga-${i}`, empresaId: empresa.id, name, email: `carga${i}@qa.example`, rol: i === 3 ? "gerente" : "asesor", recibeLeads: i < 3,
}));
await db.insert(usuarios).values(equipo).onConflictDoNothing();
await db.delete(candidatos).where(sql`${candidatos.origenExterno} like 'carga:%'`);
await db.delete(tareas).where(sql`${tareas.origenExterno} like 'carga:%'`);
await db.delete(eventos).where(sql`${eventos.origenExterno} like 'carga:%'`);

const ahora = Date.now();
const lote = Array.from({ length: cantidad }, (_, i) => {
  const dias = azar() ** 1.4 * 90;
  const creadoEn = new Date(ahora - dias * 864e5);
  const estado = dias < 0.4 ? "nuevo" : uno(["nuevo", "contactado", "contactado", "en_seguimiento", "en_seguimiento", "calificado", "no_calificado"] as const);
  const asesor = azar() < 0.03 ? null : `carga-${Math.floor(azar() * 3)}`;
  const persona = raros[i] ?? { nombre: uno(nombres), apellidos: `${uno(apellidos)} ${uno(apellidos)}` };
  return {
    empresaId: empresa.id, ...persona, compania: "", estado, creadoEn, actualizadoEn: creadoEn, asignadoEn: creadoEn, propietarioId: asesor,
    primerContactoEn: estado === "nuevo" ? null : new Date(creadoEn.getTime() + (azar() < 0.7 ? azar() * 5 : azar() * 600) * 6e4),
    valoracion: uno(["caliente", "tibio", "tibio", "frio", "frio", null] as const),
    origen: uno(["publicidad", "publicidad", "formulario_empresa", "web", "referencia_externa", "feria"] as const),
    interes: uno(intereses), ciudad: uno(["Bogotá", "Medellín", "Cali"] as const),
    telefono: i % 17 === 0 ? null : `+57 300 555 ${String(i % 10000).padStart(4, "0")}`,
    email: i % 9 === 0 ? null : `lead${i}@correo.example`, origenExterno: `carga:${i}`,
  };
});
const creados: { id: string; creadoEn: Date; propietarioId: string | null; estado: string }[] = [];
for (let i = 0; i < lote.length; i += 500) {
  creados.push(...(await db.insert(candidatos).values(lote.slice(i, i + 500)).returning({ id: candidatos.id, creadoEn: candidatos.creadoEn, propietarioId: candidatos.propietarioId, estado: candidatos.estado })));
}
const conCita = creados.filter((c) => c.estado === "calificado");
for (let i = 0; i < conCita.length; i += 500) {
  await db.insert(eventos).values(conCita.slice(i, i + 500).map((c, j) => {
    const inicio = new Date(c.creadoEn.getTime() + (1 + azar() * 9) * 864e5);
    inicio.setUTCHours(13 + Math.floor(azar() * 9), azar() < 0.5 ? 0 : 30, 0, 0);
    return { empresaId: empresa.id, asunto: `Visita a ${uno(intereses)}`, inicio, fin: new Date(inicio.getTime() + 36e5), quienObjeto: "candidatos", quienId: c.id, propietarioId: c.propietarioId, creadoEn: c.creadoEn, origenExterno: `carga:${i + j}` };
  }));
}
const [admin] = await db.select().from(usuarios).where(eq(usuarios.rol, "admin")).limit(1);
await db.insert(tareas).values(creados.slice(0, 120).map((c, i) => ({
  empresaId: empresa.id, asunto: `Llamar de nuevo (${i + 1})`, fechaVencimiento: new Date(ahora - (i % 9) * 864e5).toISOString().slice(0, 10), prioridad: i % 5 ? "normal" : "alta",
  quienObjeto: "candidatos", quienId: c.id, propietarioId: i % 2 ? admin!.id : c.propietarioId, origenExterno: `carga:${i}`,
})));
console.log(`Listo: ${creados.length} leads, ${conCita.length} citas, 120 tareas, ${equipo.length} personas.`);
process.exit(0);
