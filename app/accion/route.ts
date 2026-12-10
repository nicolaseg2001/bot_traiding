import { esLocal, no } from "@/lib/local";
import { motor } from "@/lib/motor";

export const dynamic = "force-dynamic";

/** Pausar/reanudar compras o pedir el cierre de una posición. El encabezado X-Panel frena pedidos de otras páginas. */
export async function POST(req: Request) {
  if (!esLocal(req) || req.headers.get("x-panel") !== "1") return no(403);
  let d: { a?: unknown; mint?: unknown };
  try {
    const txt = await req.text();
    if (txt.length > 2000) return no(400);
    d = JSON.parse(txt);
  } catch {
    return no(400);
  }
  motor().accion(d?.a, d?.mint);
  return Response.json({}, { headers: { "Cache-Control": "no-store" } });
}
