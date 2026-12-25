import { autorizado, no } from "@/lib/auth";
import { pedir } from "@/lib/motor";

export const dynamic = "force-dynamic";

/** Pausar/reanudar compras, rearmar después de un apagado o pedir el cierre de una posición. El encabezado X-Panel frena pedidos de otras páginas. */
export async function POST(req: Request) {
  if (!autorizado(req) || req.headers.get("x-panel") !== "1") return no(403);
  let d: { a?: unknown; mint?: unknown };
  try {
    const txt = await req.text();
    if (txt.length > 2000) return no(400);
    d = JSON.parse(txt);
  } catch {
    return no(400);
  }
  if (d?.a !== "pausa" && d?.a !== "cerrar" && d?.a !== "rearmar") return no(400);
  await pedir(d.a, typeof d.mint === "string" ? d.mint : null);
  return Response.json({}, { headers: { "Cache-Control": "no-store" } });
}
