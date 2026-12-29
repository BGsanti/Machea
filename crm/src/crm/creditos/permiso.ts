import { ErrorPermiso } from "@/auth/permisos";
import { exigirPermiso } from "@/db/empresa";
import { empresaEsInterna } from "../servidor/consultas";

/** Lo que ve a todas las empresas: solo el dueño de la cuenta de Machea. La empresa es «interna» por SQL, nunca desde la pantalla. */
export async function esDeMachea(): Promise<boolean> {
  try {
    await exigirMachea();
    return true;
  } catch (e) {
    if (e instanceof ErrorPermiso) return false;
    throw e;
  }
}

export async function exigirMachea(): Promise<void> {
  await exigirPermiso("configurar");
  if (!(await empresaEsInterna())) throw new ErrorPermiso();
}
