import { notFound, redirect } from "next/navigation";
import { requerirUsuario } from "@/auth/sesion";
import { primeraPestana } from "@/crm/navegacion";

export default async function PaginaApp({ params, searchParams }: { params: Promise<{ app: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { app } = await params;
  const usuario = await requerirUsuario();
  const destino = await primeraPestana(app, usuario.id);
  if (!destino) notFound();
  // Los parámetros viajan con la redirección: «/inicio?dias=30» abre 30 días, no 7.
  const consulta = new URLSearchParams(Object.entries(await searchParams).flatMap(([k, v]) => (v === undefined ? [] : [v].flat().map((x) => [k, x])))).toString();
  redirect(consulta ? `${destino}${destino.includes("?") ? "&" : "?"}${consulta}` : destino);
}
