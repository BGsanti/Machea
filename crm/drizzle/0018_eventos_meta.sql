CREATE TABLE "crm"."meta_cuentas" (
	"empresa_id" uuid PRIMARY KEY NOT NULL,
	"token_cifrado" text NOT NULL,
	"vence_en" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm"."meta_reglas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"clave" text,
	"evento" text NOT NULL,
	"disparador" text NOT NULL,
	"condicion" text,
	"valor_tipo" text DEFAULT 'ninguno' NOT NULL,
	"valor_fijo" numeric(16, 2),
	"activa" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "crm"."meta_conexiones" ADD COLUMN "aviso_privacidad" jsonb;--> statement-breakpoint
ALTER TABLE "crm"."meta_conexiones" ADD COLUMN "incluir_registrados" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "crm"."meta_cuentas" ADD CONSTRAINT "meta_cuentas_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."meta_reglas" ADD CONSTRAINT "meta_reglas_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "meta_reglas_empresa_id_clave_index" ON "crm"."meta_reglas" USING btree ("empresa_id","clave");