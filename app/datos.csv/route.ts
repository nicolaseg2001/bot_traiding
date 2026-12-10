import { esLocal, no } from "@/lib/local";
import { motor } from "@/lib/motor";
import type { Cerrada } from "@/lib/tipos";

export const dynamic = "force-dynamic";

const COLS: (keyof Cerrada)[] = ["sim", "mint", "abierta", "cerrada", "usd", "cobrado", "ganancia", "pct", "motivo", "riesgo"];

/** Evita que un nombre de moneda se ejecute como fórmula en Excel. */
const celda = (x: unknown) => (typeof x === "string" && /^[=+\-@\t\r]/.test(x) ? "'" + x : x);
const campo = (x: unknown) => {
  const s = String(x ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const fecha = (t: number) => {
  const d = new Date(t * 1000), z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
};

/** Todas las operaciones cerradas, para abrir en Excel. */
export function GET(req: Request) {
  if (!esLocal(req)) return no(403);
  const filas = [COLS.join(",")];
  for (const x of motor().S.cerradas)
    filas.push(COLS.map((k) => campo(k === "abierta" || k === "cerrada" ? fecha(x[k]) : celda(x[k]))).join(","));
  return new Response("﻿" + filas.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=operaciones.csv",
      "Cache-Control": "no-store",
    },
  });
}
