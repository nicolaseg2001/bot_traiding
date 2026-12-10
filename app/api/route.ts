import { esLocal, no } from "@/lib/local";
import { motor } from "@/lib/motor";

export const dynamic = "force-dynamic";

/** Foto completa del estado para el panel. */
export function GET(req: Request) {
  if (!esLocal(req)) return no(403);
  return Response.json(motor().foto(), { headers: { "Cache-Control": "no-store" } });
}
