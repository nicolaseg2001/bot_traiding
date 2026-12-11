import { cronValido, no } from "@/lib/auth";
import { vuelta } from "@/lib/motor";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // segundos: una vuelta normal tarda bastante menos

/** Una vuelta del motor. La dispara Supabase (pg_cron + pg_net) cada 20 s con el encabezado Authorization: Bearer CRON_SECRET. */
async function correr(req: Request) {
  if (!cronValido(req)) return no(401);
  try {
    return Response.json(await vuelta(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("Vuelta fallida", e);
    return Response.json({ ok: false, motivo: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export const GET = correr;
export const POST = correr;
