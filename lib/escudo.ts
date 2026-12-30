// ---------------- ESCUDO: revisa CADA orden antes de comprar. Función pura; el STAGER no compra si devuelve algo. ----------------
import { MAX_ABIERTAS, MAX_ENTRADAS_HORA, POSICION_PCT, PRECIO_VIEJO_S, RESERVA_PCT, SLIPPAGE_MAX } from "./config";
import type { Mercado } from "./tipos";

export interface Orden {
  mint: string; m: Mercado; usd: number; stop: number; ahora: number;
  /** Motivo por el que no se compra nada ahora (apagado, freno del día, horario, pausa) o "". */
  freno: string;
  total: number; caja: number; abiertas: string[]; entradasHora: number;
}

/** "" = aprobada; si no, el motivo del bloqueo. */
export function escudo(o: Orden): string {
  if (o.freno) return o.freno;
  if (o.abiertas.includes(o.mint)) return "Orden duplicada: ya hay una posición abierta en esta moneda";
  if (o.abiertas.length >= MAX_ABIERTAS) return `Ya hay ${MAX_ABIERTAS} posiciones abiertas`;
  if (o.entradasHora >= MAX_ENTRADAS_HORA) return `Ya hizo ${MAX_ENTRADAS_HORA} compras en la última hora`;
  if (!(o.m.precio > 0) || !(o.m.liq > 0)) return "Precio o liquidez inválidos";
  if (o.m.leido == null || o.ahora - o.m.leido > PRECIO_VIEJO_S) return `Precio viejo: se leyó hace más de ${PRECIO_VIEJO_S} s`;
  if (!(o.stop < 0 && o.stop > -100)) return "Orden sin stop válido";
  if (!(o.usd > 0) || o.usd > o.total * POSICION_PCT + 0.01) return `Tamaño fuera de regla: máximo ${+(POSICION_PCT * 100).toFixed(1)}% del libro`;
  if (o.usd > o.caja) return "No alcanza la caja";
  if (o.caja - o.usd < o.total * RESERVA_PCT - 0.01) return `Reserva: el ${Math.round(RESERVA_PCT * 100)}% del libro no se invierte`;
  if (o.usd / (o.m.liq / 2 + o.usd) > SLIPPAGE_MAX) return `El deslizamiento supera ${SLIPPAGE_MAX * 100}%`;
  return "";
}
