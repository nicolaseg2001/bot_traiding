// ---------------- VIGÍA: en qué régimen está el mercado ----------------
// Función pura: la usan el motor en vivo y el examen con años de datos (scripts/examen.ts), así se prueba lo mismo que corre.
import { BANDA_LATERAL, CAIDA_24H, CAIDA_7D, FRENO_MIEDO, FRENO_SOL_24H, REGIMEN_FACTOR, VOL_NERVIOSA } from "./config";

export type Regimen = keyof typeof REGIMEN_FACTOR;
export const REGIMENES = Object.keys(REGIMEN_FACTOR) as Regimen[];
export const NOMBRE_REGIMEN: Record<Regimen, string> = { calma: "calma", lateral: "lateral", nervioso: "nervioso", caida_libre: "caída libre" };

export interface Umbrales { caida24: number; caida7: number; vol: number; sol24: number; miedo: number }
export const UMBRALES: Umbrales = { caida24: CAIDA_24H, caida7: CAIDA_7D, vol: VOL_NERVIOSA, sol24: FRENO_SOL_24H, miedo: FRENO_MIEDO };

/** `cierres`: cierres diarios de SOL del más viejo al más nuevo (hacen falta 20); el último es el precio de ahora. */
export function regimen(cierres: number[], sol24: number, miedo: number, u: Umbrales = UMBRALES): { r: Regimen; motivo: string } {
  if (cierres.length < 20 || cierres.some((x) => !(x > 0))) throw new Error("faltan cierres de SOL para saber el régimen");
  const x = cierres.at(-1)!;
  const deMax = (x / Math.max(...cierres.slice(-7)) - 1) * 100;
  const ret = cierres.slice(-8).map((c, i, a) => (i ? (c / a[i - 1] - 1) * 100 : 0)).slice(1);
  const med = ret.reduce((s, r) => s + r, 0) / ret.length;
  const vol = Math.sqrt(ret.reduce((s, r) => s + (r - med) ** 2, 0) / (ret.length - 1));
  const prom = cierres.slice(-20).reduce((s, c) => s + c, 0) / 20;
  const dist = (x / prom - 1) * 100;
  const f = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
  if (sol24 <= u.caida24) return { r: "caida_libre", motivo: `SOL ${f(sol24)} en 24 h` };
  if (deMax <= u.caida7) return { r: "caida_libre", motivo: `SOL ${f(deMax)} desde su máximo de 7 días` };
  if (sol24 <= u.sol24) return { r: "nervioso", motivo: `SOL ${f(sol24)} en 24 h` };
  if (miedo < u.miedo) return { r: "nervioso", motivo: `miedo extremo (${miedo}/100)` };
  if (vol >= u.vol) return { r: "nervioso", motivo: `SOL se mueve ${vol.toFixed(1)}% por día` };
  if (dist <= -BANDA_LATERAL) return { r: "nervioso", motivo: `SOL ${f(dist)} contra su promedio de 20 días` };
  if (Math.abs(dist) < BANDA_LATERAL) return { r: "lateral", motivo: `SOL ${f(dist)} contra su promedio de 20 días` };
  return { r: "calma", motivo: `SOL ${f(dist)} arriba de su promedio de 20 días, sin sobresaltos` };
}
