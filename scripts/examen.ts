// Examen del VIGÍA con años de datos reales, caídas incluidas. Uso: npm run examen  (escribe reportes/examen-regimen.md)
// Qué mide: si achicarse o salir según el régimen protege frente a tener SOL quieto. NO mide las compras de memecoins:
// para eso no existe historial honesto (las que murieron ya no figuran en las listas) y lo hace el laboratorio, hacia adelante.
// Sin espiar: el régimen se calcula con el cierre de un día y se aplica recién al día siguiente.
import { mkdirSync, writeFileSync } from "node:fs";
import { REGIMEN_FACTOR } from "../lib/config";
import { NOMBRE_REGIMEN, regimen, REGIMENES, UMBRALES, type Regimen, type Umbrales } from "../lib/regimen";

const COSTO = 0.002; // SUPUESTO: comisión + deslizamiento por cada dólar que se compra o vende de SOL
const DIA = 86400;
const json = async (u: string) => {
  const r = await fetch(u, { headers: { "User-Agent": "simulador", Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} en ${u}`);
  return r.json();
};

const hoy = Math.floor(Date.now() / 1000 / DIA) * DIA;
const velas = new Map<number, number>();
for (let a = Date.UTC(2021, 5, 17) / 1000; a < hoy; a += 290 * DIA) {
  const b = Math.min(a + 289 * DIA, hoy - DIA); // el día de hoy no cerró: no se usa
  const l: number[][] = await json(`https://api.exchange.coinbase.com/products/SOL-USD/candles?granularity=86400&start=${new Date(a * 1000).toISOString()}&end=${new Date(b * 1000).toISOString()}`);
  for (const x of l) if (x[0] < hoy) velas.set(x[0], x[4]);
  await new Promise((r) => setTimeout(r, 300));
}
const miedo = new Map<number, number>();
for (const x of (await json("https://api.alternative.me/fng/?limit=0")).data) miedo.set(Math.floor(Number(x.timestamp) / DIA) * DIA, Number(x.value));

const T = [...velas.keys()].sort((a, b) => a - b), P = T.map((t) => velas.get(t)!);
let huecos = 0;
for (let i = 1; i < T.length; i++) if (T[i] - T[i - 1] !== DIA) huecos++;
let sinMiedo = 0;
const M = T.map((t, i) => miedo.get(t) ?? (sinMiedo++, miedo.get(T[i - 1]) ?? 50));
const regs = (u: Umbrales) => T.map((_, i): Regimen | null => (i < 20 ? null : regimen(P.slice(i - 19, i + 1), (P[i] / P[i - 1] - 1) * 100, M[i], u).r));

/** Resultado de los días (a, b]: lo expuesto cada día depende del régimen del cierre anterior. */
function correr(rs: (Regimen | null)[], a: number, b: number) {
  let v = 1, s = 1, mv = 1, ms = 1, dv = 0, ds = 0, exp = 0, cambios = 0;
  for (let i = a + 1; i <= b; i++) {
    const q = REGIMEN_FACTOR[rs[i - 1]!], r = P[i] / P[i - 1] - 1;
    v *= 1 - COSTO * Math.abs(q - exp);
    if (q !== exp) cambios++;
    v *= 1 + q * r;
    exp = (q * (1 + r)) / (1 + q * r);
    if (Math.abs(exp - q) < 0.1) exp = q; // no reajusta por diferencias chicas
    s *= 1 + r;
    mv = Math.max(mv, v); ms = Math.max(ms, s);
    dv = Math.min(dv, v / mv - 1); ds = Math.min(ds, s / ms - 1);
  }
  return { bot: v - 1, sol: s * (1 - COSTO) - 1, dv, ds, cambios };
}

const grilla: Umbrales[] = [];
for (const caida24 of [-8, -12, -16]) for (const caida7 of [-15, -20, -25, -30]) for (const vol of [4, 6, 8]) grilla.push({ ...UMBRALES, caida24, caida7, vol });
const memo = grilla.map((u) => ({ u, rs: regs(u) }));
const fijo = regs(UMBRALES);

const TRAMO = 182, AJUSTE = 365;
const f = (x: number) => `${x >= 0 ? "+" : ""}${(100 * x).toFixed(1)}%`, d = (i: number) => new Date(T[i] * 1000).toISOString().slice(0, 10);
const filas: string[] = [];
let n = 0, gana = 0, menosCaida = 0, acB = 1, acF = 1, acS = 1, ganaF = 0, menosF = 0;
for (let i = 20 + AJUSTE; i + TRAMO < T.length; i += TRAMO) {
  const punt = (rs: (Regimen | null)[]) => { const x = correr(rs, i - AJUSTE, i); return x.bot / Math.max(0.01, -x.dv); };
  const mejor = memo.reduce((a, b) => (punt(b.rs) > punt(a.rs) ? b : a));
  const x = correr(mejor.rs, i, i + TRAMO), y = correr(fijo, i, i + TRAMO);
  n++; gana += Number(x.bot > x.sol); menosCaida += Number(x.dv > x.ds); ganaF += Number(y.bot > y.sol); menosF += Number(y.dv > y.ds);
  acB *= 1 + x.bot; acF *= 1 + y.bot; acS *= 1 + x.sol;
  filas.push(`| ${d(i + 1)} a ${d(i + TRAMO)} | ${mejor.u.caida24} / ${mejor.u.caida7} / ${mejor.u.vol} | ${f(x.bot)} | ${f(y.bot)} | ${f(x.sol)} | ${f(x.dv)} | ${f(y.dv)} | ${f(x.ds)} |`);
}

// ¿Tenía sentido cada régimen? Qué hizo SOL al día siguiente de cada etiqueta.
const porR = REGIMENES.map((r) => {
  const xs = fijo.flatMap((q, i) => (q === r && i + 1 < P.length ? [(P[i + 1] / P[i] - 1) * 100] : []));
  const m = xs.reduce((s, x) => s + x, 0) / (xs.length || 1), de = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, xs.length - 1));
  return `| ${NOMBRE_REGIMEN[r]} | ${xs.length} | ${m.toFixed(2)}% | ${de.toFixed(1)}% | ${xs.length ? Math.min(...xs).toFixed(1) : "—"}% |`;
});
const crisis = ([["Terra/LUNA", "2022-05-05", "2022-05-13"], ["FTX", "2022-11-05", "2022-11-10"], ["Yen, agosto 2024", "2024-07-31", "2024-08-06"], ["Aranceles, octubre 2025", "2025-10-08", "2025-10-12"]] as const).map(([nom, a, b]) => {
  const ds = T.flatMap((_, i) => (d(i) >= a && d(i) <= b ? [i] : []));
  return ds.length ? `| ${nom} | ${f(P[ds.at(-1)!] / P[ds[0]] - 1)} | ${ds.map((i) => `${d(i).slice(5)} ${NOMBRE_REGIMEN[fijo[i]!]}`).join(" → ")} |` : `| ${nom} | sin datos | |`;
});

const apr = gana === n && menosCaida === n, aprF = ganaF === n && menosF === n;
const md = `# Examen del Vigía (régimen de mercado)

Hecho el ${new Date().toISOString().slice(0, 16)} UTC. Lo genera \`npm run examen\`; no editar a mano.

- **Datos reales:** SOL-USD diario de Coinbase, ${d(0)} a ${d(T.length - 1)} (${T.length} días, ${huecos} huecos) e índice de miedo de alternative.me (${sinMiedo} días sin dato, se usó el anterior).
- **Costo supuesto:** ${(COSTO * 100).toFixed(1)}% por cada dólar comprado o vendido. No hay financiación porque no hay apalancamiento.
- **Método:** se ajustan los umbrales con ${AJUSTE} días y se prueban en los ${TRAMO} siguientes, que no vio. Después se avanza.
- **Qué no mide:** las compras de memecoins. Eso lo examina el laboratorio, hacia adelante.

## Período por período

"Ajustado" usa los umbrales elegidos en el tramo anterior; "Config" usa los que corren hoy en \`lib/config.ts\` (esos se fijaron conociendo el pasado, así que su columna es orientativa).

| Prueba | Umbrales (24 h / 7 días / vol.) | Ajustado | Config | Tener SOL | Caída máx. ajustado | Caída máx. config | Caída máx. SOL |
|---|---|---|---|---|---|---|---|
${filas.join("\n")}
| **Todo junto** | | **${f(acB - 1)}** | **${f(acF - 1)}** | **${f(acS - 1)}** | | | |

- Ajustado: le ganó a SOL en ${gana} de ${n} períodos y cayó menos en ${menosCaida} de ${n}.
- Config: le ganó a SOL en ${ganaF} de ${n} y cayó menos en ${menosF} de ${n}.
- **Veredicto: ${apr || aprF ? "le ganó en todos los períodos" : "NO le gana a tener SOL en todos los períodos. Sirve como freno de riesgo si redujo la caída, no como fuente de ganancia"}.**

## ¿Qué pasó el día siguiente a cada etiqueta? (umbrales de config)

| Régimen | Días | SOL al día siguiente (promedio) | Variación típica | Peor día |
|---|---|---|---|---|
${porR.join("\n")}

## En las caídas conocidas (umbrales de config)

| Caída | SOL en esos días | Qué dijo el Vigía al cierre |
|---|---|---|
${crisis.join("\n")}
`;
mkdirSync("reportes", { recursive: true });
writeFileSync("reportes/examen-regimen.md", md);
console.log(md);
