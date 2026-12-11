import { autorizado, no } from "@/lib/auth";
import { Motor } from "@/lib/motor";

export const dynamic = "force-dynamic";

/** Foto completa del estado para el panel. */
export async function GET(req: Request) {
  if (!autorizado(req)) return no(401);
  const M = await Motor.cargar();
  return Response.json(await M.foto(), { headers: { "Cache-Control": "no-store" } });
}
