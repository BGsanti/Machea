CREATE TABLE "crm"."meta_conexiones" (
	"empresa_id" uuid PRIMARY KEY NOT NULL,
	"pixel_id" text NOT NULL,
	"token_cifrado" text NOT NULL,
	"codigo_prueba" text,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"ultimo_envio_en" timestamp with time zone,
	"ultimo_error" text
);
--> statement-breakpoint
CREATE TABLE "crm"."meta_envios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"candidato_id" uuid,
	"evento" text NOT NULL,
	"event_id" text NOT NULL,
	"estado" text NOT NULL,
	"detalle" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "crm"."candidatos" ADD COLUMN "atribucion" jsonb;--> statement-breakpoint
ALTER TABLE "crm"."meta_conexiones" ADD CONSTRAINT "meta_conexiones_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."meta_envios" ADD CONSTRAINT "meta_envios_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."meta_envios" ADD CONSTRAINT "meta_envios_candidato_id_candidatos_id_fk" FOREIGN KEY ("candidato_id") REFERENCES "crm"."candidatos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meta_envios_empresa_id_creado_en_index" ON "crm"."meta_envios" USING btree ("empresa_id","creado_en");--> statement-breakpoint
CREATE INDEX "meta_envios_candidato_id_evento_index" ON "crm"."meta_envios" USING btree ("candidato_id","evento");