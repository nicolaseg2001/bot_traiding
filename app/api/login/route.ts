import { claveCorrecta, claveServidor, COOKIE, ficha } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Recibe el formulario de /login: si la clave es correcta deja la sesión guardada 30 días. */
export async function POST(req: Request) {
  const form = await req.formData();
  const clave = String(form.get("clave") ?? "");
  const ok = claveCorrecta(clave);
  // "falta" = el servidor no tiene PANEL_CLAVE (no se cargó en Vercel o falta volver a publicar)
  const destino = ok ? "/" : claveServidor() ? "/login?error=1" : "/login?error=falta";
  const h = new Headers({ Location: destino, "Cache-Control": "no-store" });
  if (ok) {
    const seguro = process.env.VERCEL ? "; Secure" : "";
    h.append("Set-Cookie", `${COOKIE}=${ficha(claveServidor())}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${seguro}`);
  }
  return new Response(null, { status: 303, headers: h });
}
