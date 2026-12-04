CREATE TABLE "crm"."fotos_proyecto" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"orden" integer DEFAULT 0 NOT NULL,
	"llave" text NOT NULL,
	"tipo" text NOT NULL,
	"ancho" integer NOT NULL,
	"alto" integer NOT NULL,
	"bytes" integer NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "crm"."configuracion" ADD COLUMN "marca_colores" jsonb;--> statement-breakpoint
ALTER TABLE "crm"."configuracion" ADD COLUMN "logo_llave" text;--> statement-breakpoint
ALTER TABLE "crm"."configuracion" ADD COLUMN "logo_tipo" text;--> statement-breakpoint
ALTER TABLE "crm"."configuracion" ADD COLUMN "catalogo_slug" text;--> statement-breakpoint
ALTER TABLE "crm"."proyectos" ADD COLUMN "localidad" text;--> statement-breakpoint
ALTER TABLE "crm"."proyectos" ADD COLUMN "habitaciones" integer[];--> statement-breakpoint
ALTER TABLE "crm"."proyectos" ADD COLUMN "banos" integer;--> statement-breakpoint
ALTER TABLE "crm"."proyectos" ADD COLUMN "amenidades" text[];--> statement-breakpoint
ALTER TABLE "crm"."proyectos" ADD COLUMN "operacion" text DEFAULT 'venta' NOT NULL;--> statement-breakpoint
ALTER TABLE "crm"."proyectos" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "crm"."proyectos" ADD COLUMN "motivo_fuera_del_match" text;--> statement-breakpoint
ALTER TABLE "crm"."fotos_proyecto" ADD CONSTRAINT "fotos_proyecto_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."fotos_proyecto" ADD CONSTRAINT "fotos_proyecto_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "crm"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fotos_proyecto_proyecto_id_index" ON "crm"."fotos_proyecto" USING btree ("proyecto_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fotos_proyecto_llave_index" ON "crm"."fotos_proyecto" USING btree ("llave");--> statement-breakpoint
CREATE UNIQUE INDEX "proyectos_slug_index" ON "crm"."proyectos" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "proyectos_empresa_id_index" ON "crm"."proyectos" USING btree ("empresa_id");--> statement-breakpoint
ALTER TABLE "crm"."configuracion" ADD CONSTRAINT "configuracion_catalogoSlug_unique" UNIQUE("catalogo_slug");