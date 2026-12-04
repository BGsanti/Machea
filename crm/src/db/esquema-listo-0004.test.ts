import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { sql } from "drizzle-orm";

// Producción antes de esta versión: migraciones 0000 a 0004. Si el código nuevo se despliega antes de migrar, el CRM debe mostrar la
// pantalla «Estamos actualizando» (EsquemaIncompleto), no fallar con errores 500 al leer columnas que no existen.
const carpeta = mkdtempSync(path.join(tmpdir(), "crm-esquema-0004-"));
process.env.CRM_PGLITE_DIR = carpeta;
process.env.CRM_MIGRAR_AL_ARRANCAR = "false";
delete process.env.DATABASE_URL;

after(() => rmSync(carpeta, { recursive: true, force: true }));

test("una base en la migración 0004 se reconoce incompleta por la 0005 (catálogo y marca)", async () => {
  const { bdSinEsperar, aplicarMigraciones } = await import("./cliente");
  const { verificarEsquema, esEsquemaIncompleto } = await import("./esquema-listo");
  await aplicarMigraciones();
  const db = bdSinEsperar();
  // Se deshace lo que traen las migraciones 0005 a 0008 para dejar la base como estaba antes.
  for (const s of [
    "drop table crm.eventos_quiz",
    "drop table crm.fotos_proyecto",
    "alter table crm.configuracion drop column marca_fuente, drop column match_preguntas, drop column formulario_proyecto_id, drop column catalogo_slug, drop column logo_tipo, drop column logo_llave, drop column marca_colores",
    "alter table crm.proyectos drop column motivo_fuera_del_match, drop column slug, drop column operacion, drop column amenidades, drop column banos, drop column habitaciones, drop column localidad",
  ]) {
    await db.execute(sql.raw(s));
  }
  await assert.rejects(
    () => verificarEsquema(db),
    (e) => esEsquemaIncompleto(e) && e.paso === "migrar" && /0005_catalogo_desde_archivo/.test(e.message),
  );
});
