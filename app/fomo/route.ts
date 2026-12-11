import { autorizado, no } from "@/lib/auth";
import { actualizarFomo } from "@/lib/fomo";

export const dynamic = "force-dynamic";

/** Botón "Actualizar ahora" de la cuenta fomo. Solo lee datos; el encabezado X-Panel frena pedidos de otras páginas. */
export async function POST(req: Request) {
  if (!autorizado(req) || req.headers.get("x-panel") !== "1") return no(403);
  try {
    return Response.json(await actualizarFomo(true), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("Lectura de fomo fallida", e);
    return Response.json({ ok: false, motivo: "No se pudo leer la cuenta de fomo" }, { status: 500 });
  }
}
