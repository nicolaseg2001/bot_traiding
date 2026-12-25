import { autorizado, no } from "@/lib/auth";
import { ZONA } from "@/lib/config";
import { Motor } from "@/lib/motor";
import type { Cerrada } from "@/lib/tipos";

export const dynamic = "force-dynamic";

const COLS: (keyof Cerrada)[] = ["sim", "mint", "abierta", "cerrada", "usd", "cobrado", "ganancia", "pct", "motivo", "riesgo", "jugada"];

/** Evita que un nombre de moneda se ejecute como fórmula en Excel. */
const celda = (x: unknown) => (typeof x === "string" && /^[=+\-@\t\r]/.test(x) ? "'" + x : x);
const campo = (x: unknown) => {
  const s = String(x ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const fecha = (t: number) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: ZONA, dateStyle: "short", timeStyle: "medium" }).format(new Date(t * 1000));

/** Todas las operaciones cerradas, para abrir en Excel. */
export async function GET(req: Request) {
  if (!autorizado(req)) return no(401);
  const filas = [COLS.join(",")];
  for (const x of (await Motor.cargar()).S.cerradas)
    filas.push(COLS.map((k) => campo(k === "abierta" || k === "cerrada" ? fecha(x[k]) : celda(x[k]))).join(","));
  return new Response("﻿" + filas.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=operaciones.csv",
      "Cache-Control": "no-store",
    },
  });
}
