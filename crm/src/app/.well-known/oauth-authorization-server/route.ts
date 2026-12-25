import { publico } from "@/crm/mcp/http";
import { servidorDeAutorizacion } from "@/crm/mcp/oauth";

export const dynamic = "force-dynamic";
/** Cómo se pide ese permiso (RFC 8414). */
export const GET = () => publico(servidorDeAutorizacion());
