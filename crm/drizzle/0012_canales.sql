CREATE TABLE "crm"."canales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"propietario_id" text,
	"creado_por_id" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"nombre" text NOT NULL,
	"tipo" text DEFAULT 'otro' NOT NULL,
	"clave" text,
	"codigo" text DEFAULT substr(md5(gen_random_uuid()::text), 1, 8) NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"whatsapp" text,
	"mensaje" text,
	"notas" text
);
--> statement-breakpoint
CREATE TABLE "crm"."clics_canal" (
	"empresa_id" uuid NOT NULL,
	"canal_id" uuid NOT NULL,
	"dia" date NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "clics_canal_canal_id_dia_pk" PRIMARY KEY("canal_id","dia")
);
--> statement-breakpoint
CREATE TABLE "crm"."gastos_canal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"canal_id" uuid NOT NULL,
	"campana" text,
	"desde" date NOT NULL,
	"hasta" date NOT NULL,
	"valor" numeric(16, 2) NOT NULL,
	"creado_por_id" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm"."toques_lead" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"candidato_id" uuid NOT NULL,
	"canal_id" uuid,
	"entrada" text NOT NULL,
	"motivo" text NOT NULL,
	"campana" text,
	"conjunto" text,
	"anuncio" text,
	"campana_externa_id" text,
	"conjunto_externo_id" text,
	"anuncio_externo_id" text,
	"atribucion" jsonb,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "crm"."candidatos" ADD COLUMN "canal_id" uuid;--> statement-breakpoint
ALTER TABLE "crm"."candidatos" ADD COLUMN "canal_motivo" text;--> statement-breakpoint
ALTER TABLE "crm"."candidatos" ADD COLUMN "campana" text;--> statement-breakpoint
ALTER TABLE "crm"."candidatos" ADD COLUMN "conjunto" text;--> statement-breakpoint
ALTER TABLE "crm"."candidatos" ADD COLUMN "anuncio" text;--> statement-breakpoint
ALTER TABLE "crm"."meta_envios" ADD COLUMN "momento" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "crm"."meta_envios" ADD COLUMN "valor" numeric(16, 2);--> statement-breakpoint
ALTER TABLE "crm"."meta_envios" ADD COLUMN "intentos" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "crm"."meta_envios" ADD COLUMN "proximo_intento_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "crm"."canales" ADD CONSTRAINT "canales_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."canales" ADD CONSTRAINT "canales_propietario_id_usuarios_id_fk" FOREIGN KEY ("propietario_id") REFERENCES "crm"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."canales" ADD CONSTRAINT "canales_creado_por_id_usuarios_id_fk" FOREIGN KEY ("creado_por_id") REFERENCES "crm"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."clics_canal" ADD CONSTRAINT "clics_canal_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."clics_canal" ADD CONSTRAINT "clics_canal_canal_id_canales_id_fk" FOREIGN KEY ("canal_id") REFERENCES "crm"."canales"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD CONSTRAINT "gastos_canal_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD CONSTRAINT "gastos_canal_canal_id_canales_id_fk" FOREIGN KEY ("canal_id") REFERENCES "crm"."canales"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD CONSTRAINT "gastos_canal_creado_por_id_usuarios_id_fk" FOREIGN KEY ("creado_por_id") REFERENCES "crm"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."toques_lead" ADD CONSTRAINT "toques_lead_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."toques_lead" ADD CONSTRAINT "toques_lead_candidato_id_candidatos_id_fk" FOREIGN KEY ("candidato_id") REFERENCES "crm"."candidatos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."toques_lead" ADD CONSTRAINT "toques_lead_canal_id_canales_id_fk" FOREIGN KEY ("canal_id") REFERENCES "crm"."canales"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "canales_codigo_index" ON "crm"."canales" USING btree ("codigo");--> statement-breakpoint
CREATE UNIQUE INDEX "canales_empresa_id_clave_index" ON "crm"."canales" USING btree ("empresa_id","clave") WHERE "crm"."canales"."clave" is not null;--> statement-breakpoint
CREATE INDEX "clics_canal_empresa_id_dia_index" ON "crm"."clics_canal" USING btree ("empresa_id","dia");--> statement-breakpoint
CREATE INDEX "gastos_canal_empresa_id_desde_index" ON "crm"."gastos_canal" USING btree ("empresa_id","desde");--> statement-breakpoint
CREATE INDEX "toques_lead_candidato_id_creado_en_index" ON "crm"."toques_lead" USING btree ("candidato_id","creado_en");--> statement-breakpoint
CREATE INDEX "toques_lead_empresa_id_creado_en_index" ON "crm"."toques_lead" USING btree ("empresa_id","creado_en");--> statement-breakpoint
ALTER TABLE "crm"."candidatos" ADD CONSTRAINT "candidatos_canal_id_canales_id_fk" FOREIGN KEY ("canal_id") REFERENCES "crm"."canales"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "candidatos_empresa_id_canal_id_index" ON "crm"."candidatos" USING btree ("empresa_id","canal_id");--> statement-breakpoint
CREATE INDEX "meta_envios_proximo_intento_en_index" ON "crm"."meta_envios" USING btree ("proximo_intento_en") WHERE "crm"."meta_envios"."proximo_intento_en" is not null;