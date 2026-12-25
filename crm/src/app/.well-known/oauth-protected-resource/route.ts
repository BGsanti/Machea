import { publico } from "@/crm/mcp/http";
import { recursoProtegido } from "@/crm/mcp/oauth";

export const dynamic = "force-dynamic";
/** Dónde se pide permiso para usar el servidor MCP del CRM (RFC 9728). */
export const GET = () => publico(recursoProtegido());
