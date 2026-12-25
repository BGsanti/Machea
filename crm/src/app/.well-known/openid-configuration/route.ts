import { publico } from "@/crm/mcp/http";
import { servidorDeAutorizacion } from "@/crm/mcp/oauth";

export const dynamic = "force-dynamic";
/** Algunos clientes buscan aquí lo mismo que en oauth-authorization-server. */
export const GET = () => publico(servidorDeAutorizacion());
