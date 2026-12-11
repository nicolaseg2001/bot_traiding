// Acceso al panel con contraseña (PANEL_CLAVE) y a la vuelta del motor con CRON_SECRET.
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

export const COOKIE = "mesa_sesion";

const igual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Valor de la cookie de sesión: depende de la clave, así que cambiar PANEL_CLAVE cierra todas las sesiones. */
export const ficha = (clave: string) => createHash("sha256").update(`mesa-de-agentes:${clave}`).digest("hex");

/** La clave configurada, sin espacios ni saltos de línea que se cuelan al pegarla en Vercel. */
export const claveServidor = () => (process.env.PANEL_CLAVE ?? "").trim();

/** En tu computadora sin PANEL_CLAVE se entra directo; publicado (Vercel), sin clave no entra nadie. */
const sinClave = () => !claveServidor() && !process.env.VERCEL;

export function claveCorrecta(intento: string) {
  const clave = claveServidor();
  return !!clave && igual(intento.trim(), clave);
}

export function sesionValida(valor: string | undefined) {
  if (sinClave()) return true;
  const clave = claveServidor();
  return !!clave && !!valor && igual(valor, ficha(clave));
}

export function leerCookie(req: Request) {
  const c = req.headers.get("cookie") ?? "";
  return c.split(/;\s*/).find((x) => x.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
}

export const autorizado = (req: Request) => sesionValida(leerCookie(req));

/** La vuelta solo la puede disparar quien tenga CRON_SECRET (Supabase pg_cron). */
export function cronValido(req: Request) {
  const s = process.env.CRON_SECRET;
  return !!s && igual(req.headers.get("authorization") ?? "", `Bearer ${s}`);
}

export const no = (cod: number) =>
  new Response("no", { status: cod, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
