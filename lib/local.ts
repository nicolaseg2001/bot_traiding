import "server-only";
import { PUERTO } from "./config";

// Igual que la versión en Python: solo responde a pedidos hechos desde esta misma computadora.
// Revisar el encabezado Host evita que una página de internet use el simulador a través del navegador (DNS rebinding).
const P = Number(process.env.PORT) || PUERTO;
const PERMITIDOS = new Set([`localhost:${P}`, `127.0.0.1:${P}`]);

export const esLocal = (req: Request) => PERMITIDOS.has(req.headers.get("host") ?? "");

export const no = (cod: number) =>
  new Response("no", { status: cod, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
