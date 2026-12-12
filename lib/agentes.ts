// ---------------- AGENTES: devuelven [estado, motivo]. ok / espera (se revisa después) / veto (definitivo) ----------------
import {
  ATH_MARGEN, COMISION, COSTO_RED, DEV_MAX, EDAD_MAX, ESTRATEGIA, INSIDERS_MAX, LIQ_MIN, LP_MIN, RAPIDA_IMPULSO, RAPIDA_SUBA_VIEJA,
  SUBA_1H_MAX, TOP10_MAX,
  VOL_MAX,
} from "./config";
import type { Cadena, Mercado, Obs, Resultado } from "./tipos";

export const OK: Resultado = ["ok", "Sin problemas"];
const usd0 = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 0 });
export const edTxt = (mins: number) => (mins < 2880 ? `${Math.floor(mins / 60)} h` : `${Math.floor(mins / 1440)} días`);

/** Estrategia rápida: una moneda vieja que sube fuerte ahora entra aunque no esté en máximo histórico. */
export const viejaConImpulso = (m: Mercado) => ESTRATEGIA === "rapida" && m.c1h >= RAPIDA_SUBA_VIEJA && m.c5 > 0;

export function francotirador(_o: Obs, m: Mercado): Resultado {
  if (m.edad == null) return ["espera", "No se conoce la edad"];
  if (m.edad > EDAD_MAX && !viejaConImpulso(m)) {
    // Regla 2: con más de 6 h solo vale si está haciendo un nuevo máximo histórico (en la rápida, también si sube fuerte)
    if (m.ath == null) return ["espera", `Regla 2: tiene ${edTxt(m.edad)}; falta verificar si está en máximo histórico`];
    const abajo = m.ath ? 100 * (1 - m.precio / m.ath) : 100;
    if (abajo > ATH_MARGEN) return ["espera", `Regla 2: tiene ${edTxt(m.edad)} y está ${abajo.toFixed(0)}% debajo de su máximo histórico`];
  }
  // Con menos de 6 h todavía puede juntar liquidez: se espera y se revisa en cada escaneo
  if (m.liq < LIQ_MIN) return ["espera", `Regla 1: liquidez $${usd0(m.liq)}, mínimo $20,000; se revisa hasta las 6 h`];
  // Regla 7: mercados que no son reales o a los que se llega tarde
  if (m.compras + m.ventas === 0) return ["veto", "Regla 7: nadie compró ni vendió en la última hora; el precio no es real"];
  if (m.fdv && m.liq > m.fdv) return ["veto", `Regla 7: la liquidez ($${usd0(m.liq)}) supera el valor total ($${usd0(m.fdv)}); datos que no cuadran`];
  if (m.vol > VOL_MAX * m.liq) return ["veto", `Regla 7: volumen de 1 h $${usd0(m.vol)}, más de ${VOL_MAX} veces la liquidez; posible volumen falso`];
  if (m.c1h > SUBA_1H_MAX) return ["veto", `Regla 7: ya subió ${m.c1h.toFixed(0)}% en 1 h; se llega tarde`];
  return OK;
}

/** Filtro en origen: solo entra al radar la moneda que ya cumple las reglas numéricas.
 *  Devuelve "" si entra, o el motivo corto si no (se vuelve a mirar en PREFILTRO_REVISAR s). */
export function prefiltro(m: Mercado | null | undefined): string {
  if (!m) return "sin mercado";
  if (m.edad == null) return "edad desconocida";
  if (m.liq < LIQ_MIN) return "liquidez baja";
  if (m.compras + m.ventas === 0) return "sin operaciones";
  if (m.fdv && m.liq > m.fdv) return "liquidez mayor al valor";
  if (m.vol > VOL_MAX * m.liq) return "volumen inflado";
  if (m.c1h > SUBA_1H_MAX) return "ya subio mucho";
  // no puede estar en máximo histórico si baja en 24 h (salvo que en la rápida venga subiendo fuerte ahora)
  if (m.edad > EDAD_MAX && m.c24 <= 0 && !viejaConImpulso(m)) return "vieja y en baja";
  return "";
}

export function estafa(_o: Obs, _m: Mercado, c: Cadena): Resultado {
  if (c.top10 > TOP10_MAX) return ["veto", `Regla 3: los 10 mayores tienen ${c.top10}%`];
  if (c.dev != null && c.dev > DEV_MAX) return ["veto", `Regla 4: el creador tiene ${c.dev}%`];
  if (c.emitir) return ["veto", "Regla 4: autoridad de emisión no renunciada"];
  // Regla 5: anti-estafa
  if (c.rug) return ["veto", "Regla 5: marcada como estafa" + (c.peligros.length ? ` (${c.peligros.join(", ")})` : "")];
  if (c.congelar) return ["veto", "Regla 5: el creador puede congelar las monedas"];
  if (c.trampa) return ["veto", "Regla 5: el contrato puede bloquear o quitar monedas al transferir"];
  if (c.impuesto) return ["veto", `Regla 5: cobra ${c.impuesto}% de impuesto al transferir`];
  if (c.insiders > INSIDERS_MAX) return ["veto", `Regla 5: billeteras vinculadas tienen ${c.insiders}%, máximo ${INSIDERS_MAX}%`];
  // Regla 6: liquidez bloqueada, para que el creador no pueda retirarla
  if (c.lp == null) return ["espera", "Regla 6: todavía no se informa la liquidez bloqueada de este par"];
  if (c.lp < LP_MIN) return ["veto", `Regla 6: solo ${c.lp.toFixed(0)}% de la liquidez está bloqueada, mínimo ${LP_MIN}%`];
  return OK;
}

export function juez(_o: Obs, m: Mercado, c: Cadena): Resultado {
  if (c.top10 > TOP10_MAX || c.emitir || (c.dev != null && c.dev > DEV_MAX)) return ["veto", "El Auditor ya mató la operación"];
  const score = Math.max(0, Math.min(100, 100 - Math.round(c.top10 * 0.5) - Math.round((c.dev || 0) * 2) - Math.round(Math.max(0, -m.c5) * 0.5)));
  if (score < 80) return ["espera", `Puntaje ${score}: mínimo 80`];
  return ["ok", `Puntaje ${score}: liquidez verificable, tenencia concentrada dentro del límite`];
}

/** Estrategia rápida: el precio tiene que venir subiendo en cada uno de los últimos escaneos y en los últimos 5 min.
 *  Devuelve "" si hay impulso, o el motivo si no. */
export function impulso(o: Obs, m: Mercado): string {
  const p = o.hist.slice(-(RAPIDA_IMPULSO + 1)).map((h) => h[2]);
  if (p.length < RAPIDA_IMPULSO + 1) return `faltan escaneos para medir el impulso (${p.length}/${RAPIDA_IMPULSO + 1})`;
  for (let i = 1; i < p.length; i++) if (!(p[i] > p[i - 1])) return "el precio no viene subiendo en cada escaneo";
  if (m.c5 <= 0) return `en 5 min va ${m.c5.toFixed(1)}%`;
  return "";
}

/** Precio (en % sobre la entrada) en que la venta cubre lo invertido con comisión y red de ida y vuelta. */
export function equilibrio(usd: number, tokens: number, entrada: number, red = COSTO_RED): number {
  if (tokens <= 0 || entrada <= 0) return 0;
  return (((usd + red) / (tokens * (1 - COMISION))) / entrada - 1) * 100;
}

/** Orden en que cada moneda pasa por los agentes. El AUDITOR necesita el informe de contrato (c). */
export const FUN: [string, (o: Obs, m: Mercado, c: Cadena) => Resultado][] = [
  ["FINDER", francotirador],
  ["AUDITOR", estafa],
  ["JUDGE", juez],
];

/** [cobrado, comisión, red, deslizamiento] de vender: cuanto menos liquidez queda, peor el precio. Sin liquidez se cobra 0. */
export function desgloseVenta(tokens: number, precio: number, liq: number, red = COSTO_RED): [number, number, number, number] {
  const g = tokens * precio, r = liq / 2;
  if (r <= 0 || g <= 0) return [0, 0, 0, Math.max(0, g)];
  const b = (g * r) / (r + g), com = b * COMISION;
  return [Math.max(0, b - com - red), com, red, g - b];
}

export const ventaNeta = (tokens: number, precio: number, liq: number, red = COSTO_RED) => desgloseVenta(tokens, precio, liq, red)[0];

/** Motivos de cierre que cuentan como estafa o mercado muerto. */
export const ESTAFA = ["liquidez", "sin compradores"];
