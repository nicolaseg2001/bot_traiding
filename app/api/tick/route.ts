import { cronValido, no } from "@/lib/auth";
import { actualizarFomo } from "@/lib/fomo";
import { vuelta } from "@/lib/motor";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // segundos: una vuelta normal tarda bastante menos

/** Una vuelta del motor. La dispara Supabase (pg_cron + pg_net) cada 20 s con el encabezado Authorization: Bearer CRON_SECRET. */
async function correr(req: Request) {
  if (!cronValido(req)) return no(401);
  try {
    const r = await vuelta();
    // La cuenta de fomo va aparte: un error de fomoapi no frena al motor. Casi siempre no hay nada que leer.
    const fomo = await actualizarFomo().catch((e) => ({ ok: false, motivo: e instanceof Error ? e.message : String(e) }));
    return Response.json({ ...r, fomo: fomo.motivo }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("Vuelta fallida", e);
    return Response.json({ ok: false, motivo: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export const GET = correr;
export const POST = correr;
