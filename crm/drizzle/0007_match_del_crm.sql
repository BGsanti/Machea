CREATE TABLE "crm"."eventos_quiz" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"ip_hash" text NOT NULL,
	"candidato_id" uuid,
	"datos" jsonb,
	"consentimiento" jsonb,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "crm"."configuracion" ADD COLUMN "match_preguntas" jsonb;--> statement-breakpoint
ALTER TABLE "crm"."eventos_quiz" ADD CONSTRAINT "eventos_quiz_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."eventos_quiz" ADD CONSTRAINT "eventos_quiz_candidato_id_candidatos_id_fk" FOREIGN KEY ("candidato_id") REFERENCES "crm"."candidatos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "eventos_quiz_empresa_id_tipo_creado_en_index" ON "crm"."eventos_quiz" USING btree ("empresa_id","tipo","creado_en");--> statement-breakpoint
CREATE INDEX "eventos_quiz_ip_hash_creado_en_index" ON "crm"."eventos_quiz" USING btree ("ip_hash","creado_en");