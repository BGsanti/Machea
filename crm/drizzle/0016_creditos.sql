CREATE TABLE "crm"."consumos_credito" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"usuario_id" text,
	"tipo" text NOT NULL,
	"referencia" text NOT NULL,
	"creditos" integer NOT NULL,
	"detalle" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "crm"."empresas" ADD COLUMN "plan" text;--> statement-breakpoint
ALTER TABLE "crm"."empresas" ADD COLUMN "creditos_mes" integer;--> statement-breakpoint
ALTER TABLE "crm"."consumos_credito" ADD CONSTRAINT "consumos_credito_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."consumos_credito" ADD CONSTRAINT "consumos_credito_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "crm"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "consumos_credito_empresa_id_tipo_referencia_index" ON "crm"."consumos_credito" USING btree ("empresa_id","tipo","referencia");--> statement-breakpoint
CREATE INDEX "consumos_credito_empresa_id_creado_en_index" ON "crm"."consumos_credito" USING btree ("empresa_id","creado_en");