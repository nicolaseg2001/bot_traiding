import { autorizado, no } from "@/lib/auth";
import { vistaFomo } from "@/lib/fomo";
import { Motor } from "@/lib/motor";

export const dynamic = "force-dynamic";

/** Foto completa del estado para el panel. */
export async function GET(req: Request) {
  if (!autorizado(req)) return no(401);
  const M = await Motor.cargar();
  const [foto, fomo] = await Promise.all([M.foto(), vistaFomo()]);
  return Response.json({ ...foto, fomo }, { headers: { "Cache-Control": "no-store" } });
}
