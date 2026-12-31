ALTER TABLE "crm"."candidatos" ADD COLUMN IF NOT EXISTS "documentos" jsonb;--> statement-breakpoint
ALTER TABLE "crm"."configuracion" ADD COLUMN IF NOT EXISTS "automatizaciones" jsonb;--> statement-breakpoint
ALTER TABLE "crm"."configuracion" ADD COLUMN IF NOT EXISTS "comision_ventas" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN IF NOT EXISTS "conjunto" text;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN IF NOT EXISTS "anuncio" text;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN IF NOT EXISTS "campana_externa_id" text;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN IF NOT EXISTS "conjunto_externo_id" text;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN IF NOT EXISTS "anuncio_externo_id" text;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN IF NOT EXISTS "impresiones" integer;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN IF NOT EXISTS "clics" integer;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN IF NOT EXISTS "alcance" integer;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN IF NOT EXISTS "origen" text DEFAULT 'manual' NOT NULL;