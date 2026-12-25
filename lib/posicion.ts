// ---------------- ENTRAR Y SALIR: la misma cuenta para el libro de $100 y para el laboratorio ----------------
// Si fueran dos copias, el examen probaría una cosa y el libro haría otra.
import { equilibrio } from "./agentes";
import { COMISION, COSTO_RED, costoRed, JUGADAS, LIQ_CAIDA, type Jugada } from "./config";
import type { Mercado, Posicion } from "./tipos";

const signo = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(0)}%`;

/** Arma la posición de una compra simulada: descuenta comisión y red, y el precio empeora según la liquidez del pozo. */
export function abrir(mint: string, m: Mercado, usd: number, jugada: string, riesgo: string, t: number) {
  const cr = costoRed(mint);
  const neto = (usd - cr) * (1 - COMISION), r = m.liq / 2;
  const p: Posicion = {
    mint, sim: (m.red || "solana") === "solana" ? m.simbolo : `${m.simbolo} (${m.red})`, costo_red: cr, url: m.url, par: m.par, usd,
    tokens: ((neto / m.precio) * r) / (r + neto), entrada: m.precio, precio: m.precio, liq: m.liq, liq0: m.liq, pico: m.precio, t,
    stop: JUGADAS[jugada].stop, vendido: 0, cobrado: 0, faltas: 0, riesgo, h5: [], cerrar: false, jugada,
  };
  return { p, com: (usd - cr) * COMISION, red: cr, imp: (neto * neto) / (r + neto) };
}

export type Salida = { cerrar: true; motivo: string } | { cerrar: false; pct: number } | null;

/** Qué hacer con una posición que ya tiene el precio, la liquidez y el pico al día. null = seguir. */
export function salida(p: Posicion, j: Jugada, t: number): Salida {
  const pct = (p.precio / p.entrada - 1) * 100;
  const fin = (motivo: string): Salida => ({ cerrar: true, motivo });
  // Retiro de liquidez (rug): el precio deja de significar algo, hay que salir con lo que quede
  if (p.liq < p.liq0 * (1 - LIQ_CAIDA / 100))
    return fin(`La liquidez cayó ${(100 * (1 - p.liq / p.liq0)).toFixed(0)}% desde la compra: posible retiro del creador`);
  if (pct <= p.stop) return fin(`Límite de pérdida (${pct.toFixed(0)}%); stop fijo`);
  if (j.tipo === "paciente") {
    if (pct >= j.toma && p.vendido < 50) return { cerrar: false, pct };
    return p.vendido >= 50 && p.precio < p.pico * (1 - j.trail / 100) ? fin(`Cayó ${j.trail}% desde el máximo`) : null;
  }
  /* Tipo "rapida": sale entera, sin ventas parciales.
   *  - Desde +toma%: sigue al máximo y vende si cae trail% desde ahí (nunca debajo del equilibrio).
   *  - Si llegó a la mitad de la toma y vuelve al equilibrio: vende sin perder en vez de esperar al stop.
   *  - A los `minutos` vende igual: la plata quieta no rinde. */
  const max = (p.pico / p.entrada - 1) * 100;
  const piso = equilibrio(p.usd, p.tokens, p.entrada, p.costo_red ?? COSTO_RED) + 1; // 1 punto más por el deslizamiento de la venta
  if (max >= j.toma) {
    const sigue = Math.max(piso, ((p.pico * (1 - j.trail / 100)) / p.entrada - 1) * 100);
    // El precio se mira cada unos segundos: puede saltar de largo y salir perdiendo. El motivo no promete una ganancia que quizá no hubo.
    if (pct <= sigue) return fin(`Llegó a ${signo(max)} y bajó a ${signo(pct)}: ${pct >= piso - 1 ? "aseguró ganancia" : "saltó por debajo del equilibrio"}`);
  } else if (max >= j.toma / 2 && pct <= piso) return fin(`Llegó a ${signo(max)} y volvió al equilibrio`);
  if (j.minutos != null && (t - p.t) / 60 >= j.minutos) return fin(`${j.minutos} min sin despegar (${signo(pct)}): libera la plata`);
  return null;
}
