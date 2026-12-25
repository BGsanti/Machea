CREATE TABLE "crm"."conexiones_externas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"proveedor" text NOT NULL,
	"credenciales" text NOT NULL,
	"estado" text DEFAULT 'activa' NOT NULL,
	"al_dia" boolean DEFAULT true NOT NULL,
	"cursor" text,
	"en_curso" jsonb,
	"total" integer,
	"ultimo_resultado" jsonb,
	"ultima_en" timestamp with time zone,
	"proxima_en" timestamp with time zone,
	"ultimo_error" text,
	"ocupada_hasta" timestamp with time zone,
	"autorizacion" jsonb NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm"."contactos_externos" (
	"conexion_id" uuid NOT NULL,
	"externo_id" text NOT NULL,
	"empresa_id" uuid NOT NULL,
	"candidato_id" uuid,
	"huella" text NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contactos_externos_conexion_id_externo_id_pk" PRIMARY KEY("conexion_id","externo_id")
);
--> statement-breakpoint
CREATE TABLE "crm"."facebook_leads" (
	"leadgen_id" text PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"pagina_id" text NOT NULL,
	"formulario_id" text,
	"anuncio_id" text,
	"estado" text DEFAULT 'pendiente' NOT NULL,
	"intentos" integer DEFAULT 0 NOT NULL,
	"proximo_intento_en" timestamp with time zone,
	"detalle" text,
	"candidato_id" uuid,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm"."facebook_paginas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"pagina_id" text NOT NULL,
	"nombre" text NOT NULL,
	"token_cifrado" text NOT NULL,
	"activa" boolean DEFAULT false NOT NULL,
	"conectada_por_id" text,
	"ultimo_lead_en" timestamp with time zone,
	"ultimo_error" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "facebook_paginas_paginaId_unique" UNIQUE("pagina_id")
);
--> statement-breakpoint
CREATE TABLE "crm"."mcp_accesos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"usuario_id" text NOT NULL,
	"cliente" text NOT NULL,
	"cliente_hash" text NOT NULL,
	"escribir" boolean DEFAULT false NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"ultimo_uso_en" timestamp with time zone,
	"revocado_en" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "crm"."mcp_acciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"usuario_id" text,
	"acceso_id" uuid,
	"herramienta" text NOT NULL,
	"detalle" text,
	"ok" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm"."mcp_tokens" (
	"hash" text PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"acceso_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"redirige_a" text,
	"reto" text,
	"vence_en" timestamp with time zone NOT NULL,
	"usado_en" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "crm"."candidatos" ADD COLUMN "migrado_de" text;--> statement-breakpoint
ALTER TABLE "crm"."candidatos" ADD COLUMN "no_contactar" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "crm"."conexiones_externas" ADD CONSTRAINT "conexiones_externas_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."contactos_externos" ADD CONSTRAINT "contactos_externos_conexion_id_conexiones_externas_id_fk" FOREIGN KEY ("conexion_id") REFERENCES "crm"."conexiones_externas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."contactos_externos" ADD CONSTRAINT "contactos_externos_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."contactos_externos" ADD CONSTRAINT "contactos_externos_candidato_id_candidatos_id_fk" FOREIGN KEY ("candidato_id") REFERENCES "crm"."candidatos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."facebook_leads" ADD CONSTRAINT "facebook_leads_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."facebook_leads" ADD CONSTRAINT "facebook_leads_candidato_id_candidatos_id_fk" FOREIGN KEY ("candidato_id") REFERENCES "crm"."candidatos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."facebook_paginas" ADD CONSTRAINT "facebook_paginas_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."facebook_paginas" ADD CONSTRAINT "facebook_paginas_conectada_por_id_usuarios_id_fk" FOREIGN KEY ("conectada_por_id") REFERENCES "crm"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."mcp_accesos" ADD CONSTRAINT "mcp_accesos_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."mcp_accesos" ADD CONSTRAINT "mcp_accesos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "crm"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."mcp_acciones" ADD CONSTRAINT "mcp_acciones_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."mcp_acciones" ADD CONSTRAINT "mcp_acciones_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "crm"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."mcp_acciones" ADD CONSTRAINT "mcp_acciones_acceso_id_mcp_accesos_id_fk" FOREIGN KEY ("acceso_id") REFERENCES "crm"."mcp_accesos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."mcp_tokens" ADD CONSTRAINT "mcp_tokens_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm"."mcp_tokens" ADD CONSTRAINT "mcp_tokens_acceso_id_mcp_accesos_id_fk" FOREIGN KEY ("acceso_id") REFERENCES "crm"."mcp_accesos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conexiones_externas_empresa_id_proveedor_index" ON "crm"."conexiones_externas" USING btree ("empresa_id","proveedor");--> statement-breakpoint
CREATE INDEX "conexiones_externas_proxima_en_index" ON "crm"."conexiones_externas" USING btree ("proxima_en") WHERE "crm"."conexiones_externas"."proxima_en" is not null;--> statement-breakpoint
CREATE INDEX "contactos_externos_candidato_id_index" ON "crm"."contactos_externos" USING btree ("candidato_id");--> statement-breakpoint
CREATE INDEX "facebook_leads_empresa_id_creado_en_index" ON "crm"."facebook_leads" USING btree ("empresa_id","creado_en");--> statement-breakpoint
CREATE INDEX "facebook_leads_proximo_intento_en_index" ON "crm"."facebook_leads" USING btree ("proximo_intento_en") WHERE "crm"."facebook_leads"."proximo_intento_en" is not null;--> statement-breakpoint
CREATE INDEX "facebook_paginas_empresa_id_index" ON "crm"."facebook_paginas" USING btree ("empresa_id");--> statement-breakpoint
CREATE INDEX "mcp_accesos_empresa_id_usuario_id_index" ON "crm"."mcp_accesos" USING btree ("empresa_id","usuario_id");--> statement-breakpoint
CREATE INDEX "mcp_acciones_empresa_id_creado_en_index" ON "crm"."mcp_acciones" USING btree ("empresa_id","creado_en");--> statement-breakpoint
CREATE INDEX "mcp_acciones_acceso_id_creado_en_index" ON "crm"."mcp_acciones" USING btree ("acceso_id","creado_en");--> statement-breakpoint
CREATE INDEX "mcp_tokens_acceso_id_index" ON "crm"."mcp_tokens" USING btree ("acceso_id");--> statement-breakpoint
CREATE INDEX "mcp_tokens_vence_en_index" ON "crm"."mcp_tokens" USING btree ("vence_en");