CREATE TABLE "crm"."contratos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"usuario_id" text,
	"version" text NOT NULL,
	"razon_social" text NOT NULL,
	"firmante" text NOT NULL,
	"texto" text NOT NULL,
	"firma" text NOT NULL,
	"correo" text NOT NULL,
	"codigo_hash" text NOT NULL,
	"codigo_vence_en" timestamp with time zone NOT NULL,
	"intentos" integer DEFAULT 0 NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"firmado_en" timestamp with time zone,
	"ip" text,
	"navegador" text,
	"huella" text
);
--> statement-breakpoint
ALTER TABLE "crm"."contratos" ADD CONSTRAINT "contratos_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "crm"."empresas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "contratos_empresa_id_version_index" ON "crm"."contratos" USING btree ("empresa_id","version") WHERE "crm"."contratos"."firmado_en" is not null;--> statement-breakpoint
CREATE INDEX "contratos_empresa_id_creado_en_index" ON "crm"."contratos" USING btree ("empresa_id","creado_en");--> statement-breakpoint
-- Lo firmado no se cambia ni se borra, ni siquiera desde el propio CRM.
CREATE FUNCTION "crm"."contrato_firmado_fijo"() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
	IF OLD.firmado_en IS NOT NULL THEN
		RAISE EXCEPTION 'Un contrato firmado no se puede cambiar ni borrar.';
	END IF;
	IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
	RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "contratos_firmado_fijo" BEFORE UPDATE OR DELETE ON "crm"."contratos" FOR EACH ROW EXECUTE FUNCTION "crm"."contrato_firmado_fijo"();