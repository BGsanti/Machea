ALTER TABLE "crm"."configuracion" ADD COLUMN "comision_ventas" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN "conjunto" text;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN "anuncio" text;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN "campana_externa_id" text;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN "conjunto_externo_id" text;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN "anuncio_externo_id" text;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN "impresiones" integer;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN "clics" integer;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN "alcance" integer;--> statement-breakpoint
ALTER TABLE "crm"."gastos_canal" ADD COLUMN "origen" text DEFAULT 'manual' NOT NULL;