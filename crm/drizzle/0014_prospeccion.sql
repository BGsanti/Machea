CREATE TABLE "crm"."prospecto_contactos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"prospecto_id" uuid NOT NULL,
	"usuario_id" text,
	"canal" text NOT NULL,
	"resultado" text NOT NULL,
	"nota" text,
	"antes" jsonb,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm"."prospecto_personas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"prospecto_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"cargo" text,
	"correo" text,
	"telefono" text,
	"linkedin" text,
	"fuente" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm"."prospectos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"propietario_id" text,
	"creado_por_id" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"nombre" text NOT NULL,
	"clave" text NOT NULL,
	"tipo" text DEFAULT 'inmobiliaria' NOT NULL,
	"ciudad" text,
	"sitio_web" text,
	"dominio" text,
	"linkedin" text,
	"telefonos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"correos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"prioridad" text DEFAULT 'C' NOT NULL,
	"puntaje" integer,
	"porque" text,
	"proyecto" text,
	"notas" text,
	"fuente" text,
	"estado" text DEFAULT 'sin_empezar' NOT NULL,
	"paso" integer DEFAULT 0 NOT NULL,
	"proximo_en" date,
	"ultimo_contacto_en" timestamp with time zone,
	"no_contactar" boolean DEFAULT false NOT NULL,
	"con_camila_en" timestamp with time zone,
	"candidato_id" uuid,
	"logo" text,
	"logo_buscado_en" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "crm"."prospecto_contactos" ADD CONSTRAINT "prospecto_contactos_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."prospecto_contactos" ADD CONSTRAINT "prospecto_contactos_prospecto_id_prospectos_id_fk" FOREIGN KEY ("prospecto_id") REFERENCES "crm"."prospectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."prospecto_contactos" ADD CONSTRAINT "prospecto_contactos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "crm"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."prospecto_personas" ADD CONSTRAINT "prospecto_personas_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."prospecto_personas" ADD CONSTRAINT "prospecto_personas_prospecto_id_prospectos_id_fk" FOREIGN KEY ("prospecto_id") REFERENCES "crm"."prospectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."prospectos" ADD CONSTRAINT "prospectos_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."prospectos" ADD CONSTRAINT "prospectos_propietario_id_usuarios_id_fk" FOREIGN KEY ("propietario_id") REFERENCES "crm"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."prospectos" ADD CONSTRAINT "prospectos_creado_por_id_usuarios_id_fk" FOREIGN KEY ("creado_por_id") REFERENCES "crm"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."prospectos" ADD CONSTRAINT "prospectos_candidato_id_candidatos_id_fk" FOREIGN KEY ("candidato_id") REFERENCES "crm"."candidatos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "prospecto_contactos_prospecto_id_creado_en_index" ON "crm"."prospecto_contactos" USING btree ("prospecto_id","creado_en");--> statement-breakpoint
CREATE INDEX "prospecto_contactos_empresa_id_creado_en_index" ON "crm"."prospecto_contactos" USING btree ("empresa_id","creado_en");--> statement-breakpoint
CREATE INDEX "prospecto_personas_prospecto_id_index" ON "crm"."prospecto_personas" USING btree ("prospecto_id");--> statement-breakpoint
CREATE UNIQUE INDEX "prospectos_empresa_id_clave_index" ON "crm"."prospectos" USING btree ("empresa_id","clave");--> statement-breakpoint
CREATE INDEX "prospectos_empresa_id_proximo_en_index" ON "crm"."prospectos" USING btree ("empresa_id","proximo_en");--> statement-breakpoint
CREATE INDEX "prospectos_empresa_id_propietario_id_index" ON "crm"."prospectos" USING btree ("empresa_id","propietario_id");