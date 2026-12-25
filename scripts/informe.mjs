// Informe para los agentes de Claude y el turno noche. SOLO LECTURA: abre la base en una transacción que no puede escribir.
// Uso: npm run informe            (últimas 24 h)
//      npm run informe -- 72      (últimas 72 h)
import postgres from "postgres";

const horas = Math.min(24 * 90, Math.max(1, Number(process.argv[2]) || 24));
const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!DATABASE_URL) throw new Error("Falta DATABASE_URL (o POSTGRES_URL) en .env.local");
const u = new URL(DATABASE_URL);
for (const p of ["supa", "pgbouncer"]) u.searchParams.delete(p);
const s = postgres(u.toString(), { prepare: false, max: 1, onnotice: () => {} });
const ahora = Date.now() / 1000, desde = ahora - horas * 3600;
const f = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 16) + "Z" : null);
const r2 = (x) => (typeof x === "number" ? Math.round(x * 100) / 100 : x);

try {
  const d = await s.begin("read only", async (tx) => {
    const kv = Object.fromEntries((await tx`select k, v from kv where k in ('s', 'rt', 'lab')`).map((x) => [x.k, x.v]));
    const [{ hay }] = await tx`select to_regclass('public.lab') is not null as hay`;
    return {
      kv,
      ev: await tx`select tipo, agente, count(*)::int as n from ev where t > ${desde} group by 1, 2 order by 3 desc`,
      sis: await tx`select t, agente, txt from ev where t > ${desde} and tipo = 'SISTEMA' order by t desc limit 30`,
      lab: hay ? await tx`select jugada, regimen, count(*)::int as n, avg(pct) as media, percentile_cont(0.5) within group (order by pct) as mediana,
        avg((pct > 0)::int) * 100 as acierto, min(pct) as peor, max(pct) as mejor from lab where t1 > ${desde} group by 1, 2 order by 1, 2` : [],
      motivos: hay ? await tx`select jugada, regexp_replace(motivo, '[-+]?[0-9]+', 'N', 'g') as motivo, count(*)::int as n, avg(pct) as media
        from lab where t1 > ${desde} group by 1, 2 order by 1, 3 desc` : [],
    };
  });
  const { s: S, rt, lab } = d.kv;
  if (!S) throw new Error("La base no tiene estado del motor todavía");
  const pos = Object.values(S.pos);
  console.log(JSON.stringify({
    fuente: "Supabase, solo lectura", generado: f(ahora), horas, simulado: true,
    motor: { ultimo_escaneo: f(rt?.ultScan), parado: ahora - (rt?.ultScan ?? 0) > 300, error: rt?.error || "" },
    mercado: rt?.ctx ? { ...rt.ctx, t: f(rt.ctx.t) } : null,
    libro: { caja: r2(S.caja), capital_inicial: 100, maximo: r2(S.maximo), pausa: S.pausa, apagado: S.apagado || "", costos: S.costos },
    abiertas: pos.map((p) => ({ sim: p.sim, jugada: p.jugada, usd: p.usd, desde: f(p.t), pct_precio: r2((p.precio / p.entrada - 1) * 100) })),
    cerradas_periodo: S.cerradas.filter((x) => x.cerrada > desde).map((x) => ({ sim: x.sim, jugada: x.jugada, usd: x.usd, minutos: r2((x.cerrada - x.abierta) / 60), pct: r2(x.pct), ganancia: r2(x.ganancia), motivo: x.motivo })),
    cerradas_total: { n: S.cerradas.length, ganancia: r2(S.cerradas.reduce((a, x) => a + x.ganancia, 0)) },
    escudo_bloqueos_desde_el_parte: rt?.bloqueos ?? {},
    examen: rt?.examen ?? [], laboratorio_abiertas: Object.keys(lab?.pruebas ?? {}).length,
    laboratorio_periodo: d.lab.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === "string" && k !== "jugada" && k !== "regimen" ? r2(Number(v)) : r2(v)]))),
    laboratorio_motivos: d.motivos.map((x) => ({ ...x, media: r2(Number(x.media)) })),
    eventos: d.ev, sistema: d.sis.map((x) => ({ t: f(x.t), agente: x.agente, txt: x.txt })), parte: rt?.parte?.texto ?? null,
  }, null, 1));
} finally {
  await s.end();
}
