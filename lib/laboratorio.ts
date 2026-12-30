// ---------------- LAB y ESTRATEGA ----------------
// El LAB opera en la sombra: cada moneda que aprueban los agentes se "compra" con todas las jugadas, con precios reales y los
// mismos costos que el libro, sin tocar el saldo. Las reglas quedan fijas ANTES de ver el resultado, así que todo es dato nuevo.
import { desgloseVenta, ventaNeta } from "./agentes";
import {
  COMISION, COSTO_RED, EXAMEN_MIN_OPS, EXAMEN_MIN_REGIMEN, EXAMEN_PERIODOS, EXAMEN_PERIODOS_OK, EXAMEN_SIN_MEJORES, JUGADAS, LAB_MAX,
  LAB_MAX_H, LAB_REPETIR_H, LIQ_CAIDA, POSICION_PCT, VUELTA_S,
} from "./config";
import { abrir, salida } from "./posicion";
import { NOMBRE_REGIMEN, type Regimen } from "./regimen";
import type { LabEstado, Mercado, OpLab, Veredicto } from "./tipos";

/** Identifica la versión exacta de una jugada, de los costos y del tamaño de compra (cambia cuánto pesan los costos fijos
 *  y cuánto cae el libro): si cambia un número, el examen empieza de cero. */
export const firma = (j: string) => {
  const x = JUGADAS[j];
  return [j, x.tipo, x.stop, +x.toma.toFixed(2), +x.trail.toFixed(2), x.minutos ?? "-", x.impulso ? "i" : "-", COMISION, COSTO_RED, LIQ_CAIDA, LAB_MAX_H, VUELTA_S, +POSICION_PCT.toFixed(4)].join("/");
};

export const labNuevo = (): LabEstado => ({ pruebas: {}, vistos: {} });

/** Abre las pruebas que correspondan a una moneda aprobada. Devuelve cuántas abrió. */
export function labAbrir(L: LabEstado, mint: string, m: Mercado, usd: number, conImpulso: boolean, reg: Regimen, sol: number | null, t: number) {
  let n = 0;
  if (!sol || !(m.precio > 0) || !(m.liq > 0)) return 0; // sin precio de SOL no se podría comparar
  for (const [j, x] of Object.entries(JUGADAS)) {
    const k = `${j}|${mint}`;
    if (k in L.pruebas || k in L.vistos || (x.impulso && !conImpulso) || Object.keys(L.pruebas).length >= LAB_MAX) continue;
    L.pruebas[k] = { p: abrir(mint, m, usd, j, "", t).p, firma: firma(j), regimen: reg, sol0: sol };
    L.vistos[k] = t;
    n++;
  }
  return n;
}

/** Monedas que el laboratorio necesita mirar en esta vuelta, con su par. */
export const labPares = (L: LabEstado) => Object.fromEntries(Object.values(L.pruebas).map(({ p }) => [p.mint, p.par]));

/** Pasa los precios nuevos por las pruebas abiertas y devuelve las que se cerraron.
 *  En `ms`: null = la moneda no tiene mercado; ausente = no se pudo leer (no se toca). */
export function labRevisar(L: LabEstado, ms: Record<string, Mercado | null>, sol: number | null, t: number): OpLab[] {
  const cerradas: OpLab[] = [];
  for (const [k, s] of Object.entries(L.pruebas)) {
    const p = s.p, j = JUGADAS[p.jugada ?? ""];
    if (!j || s.firma !== firma(p.jugada!)) {
      delete L.pruebas[k]; // la jugada cambió en el medio: esa prueba ya no sirve
      continue;
    }
    const fin = (motivo: string) => {
      const v = p.sin_ops ? 0 : ventaNeta(p.tokens, p.precio, p.liq, p.costo_red);
      cerradas.push({
        t0: p.t, t1: t, jugada: p.jugada!, firma: s.firma, regimen: s.regimen, mint: p.mint, sim: p.sim, usd: p.usd,
        pct: (100 * (p.cobrado + v - p.usd)) / p.usd, sol0: s.sol0, sol1: sol ?? s.sol0, motivo,
      });
      delete L.pruebas[k];
    };
    const m = ms[p.mint];
    const vencida = t - p.t > LAB_MAX_H * 3600;
    if (m === undefined) continue;
    if (m === null) {
      if (++p.faltas >= 3) {
        p.liq = 0;
        fin("La liquidez desapareció");
      }
      continue;
    }
    Object.assign(p, { faltas: 0, precio: m.precio, liq: m.liq, sin_ops: m.compras + m.ventas === 0 });
    if (p.sin_ops) {
      if (vencida) fin("Sin compradores al vencer la prueba: se cobra $0");
      continue;
    }
    p.pico = Math.max(p.pico, m.precio);
    const q = salida(p, j, t);
    if (q?.cerrar) fin(q.motivo);
    else if (vencida) fin(`Prueba vencida a las ${LAB_MAX_H} h`);
    else if (q) {
      p.cobrado += desgloseVenta(p.tokens / 2, p.precio, p.liq, p.costo_red)[0];
      p.tokens /= 2;
      p.vendido = 50;
    }
  }
  for (const [k, v] of Object.entries(L.vistos)) if (t - v > LAB_REPETIR_H * 3600 && !(k in L.pruebas)) delete L.vistos[k];
  return cerradas;
}

const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

/** Un libro que pone POSICION_PCT en cada prueba, contra tener SOL ese mismo tiempo. Todo en %. */
function curva(xs: OpLab[]) {
  let v = 1, mv = 1, dd = 0, ms = xs[0].sol0, dds = 0;
  for (const x of xs) {
    v *= 1 + (POSICION_PCT * x.pct) / 100;
    mv = Math.max(mv, v);
    dd = Math.max(dd, 1 - v / mv);
    ms = Math.max(ms, x.sol1);
    dds = Math.max(dds, 1 - x.sol1 / ms);
  }
  return { bot: (v - 1) * 100, sol: (xs.at(-1)!.sol1 / xs[0].sol0 - 1) * 100, dd: dd * 100, ddSol: dds * 100 };
}

/** Examen de una jugada con sus pruebas cerradas. Las de caída libre no cuentan: ahí el libro nunca compra. */
export function examinar(jugada: string, ops: OpLab[]): Veredicto {
  const f = firma(jugada);
  const xs = ops.filter((x) => x.firma === f && x.regimen !== "caida_libre").sort((a, b) => a.t1 - b.t1);
  const pcts = xs.map((x) => x.pct), porRegimen: Veredicto["porRegimen"] = {};
  for (const r of new Set(xs.map((x) => x.regimen))) {
    const q = xs.filter((x) => x.regimen === r).map((x) => x.pct);
    porRegimen[r] = { n: q.length, media: media(q) };
  }
  const base = { jugada, n: xs.length, media: media(pcts), acierto: xs.length ? (100 * pcts.filter((x) => x > 0).length) / xs.length : 0, porRegimen };
  if (!xs.length) return { ...base, bot: 0, sol: 0, dd: 0, ddSol: 0, periodos: [], aprobada: false, motivo: `faltan ${EXAMEN_MIN_OPS} pruebas` };
  const c = curva(xs);
  const tramos = Math.min(EXAMEN_PERIODOS, xs.length);
  const periodos = Array.from({ length: tramos }, (_, i) => {
    const q = xs.slice(Math.floor((i * xs.length) / tramos), Math.floor(((i + 1) * xs.length) / tramos));
    const { bot, sol } = curva(q);
    return { desde: q[0].t0, hasta: q.at(-1)!.t1, n: q.length, media: media(q.map((x) => x.pct)), bot, sol };
  });
  const bien = periodos.filter((p) => p.media > 0 && p.bot > p.sol).length;
  const sinMejores = media([...pcts].sort((a, b) => b - a).slice(EXAMEN_SIN_MEJORES));
  const f1 = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(1)}%`;
  const falla =
    xs.length < EXAMEN_MIN_OPS ? `faltan ${EXAMEN_MIN_OPS - xs.length} pruebas de ${EXAMEN_MIN_OPS}`
    : base.media <= 0 ? `pierde ${f1(base.media)} por operación después de costos`
    : c.bot <= c.sol ? `no le gana a tener SOL (${f1(c.bot)} contra ${f1(c.sol)})`
    : c.dd >= c.ddSol ? `cayó más que SOL (${c.dd.toFixed(1)}% contra ${c.ddSol.toFixed(1)}%)`
    : bien < EXAMEN_PERIODOS_OK ? `solo le fue bien en ${bien} de ${periodos.length} períodos`
    : sinMejores <= 0 ? `sin sus ${EXAMEN_SIN_MEJORES} mejores operaciones pierde: fue suerte`
    : "";
  return { ...base, ...c, periodos, aprobada: !falla, motivo: falla || `aprobada: ${f1(base.media)} por operación, ${bien} de ${periodos.length} períodos` };
}

/** ESTRATEGA: la mejor jugada aprobada para este régimen. Sin evidencia en el régimen actual, no se opera. */
export function elegir(ex: Veredicto[], reg: Regimen): { jugada: string | null; motivo: string } {
  const ap = ex.filter((v) => v.aprobada);
  if (!ap.length) return { jugada: null, motivo: `ninguna jugada aprobó el examen (${ex.map((v) => `${v.jugada}: ${v.motivo}`).join("; ") || "todavía no hay pruebas"})` };
  const ok = ap.filter((v) => (v.porRegimen[reg]?.n ?? 0) >= EXAMEN_MIN_REGIMEN && v.porRegimen[reg]!.media > 0)
    .sort((a, b) => b.porRegimen[reg]!.media - a.porRegimen[reg]!.media)[0];
  return ok ? { jugada: ok.jugada, motivo: ok.motivo } : { jugada: null, motivo: `ninguna jugada aprobada tiene ${EXAMEN_MIN_REGIMEN} pruebas ganadoras con mercado ${NOMBRE_REGIMEN[reg]}` };
}
