// Gráfico del saldo comparado con haber tenido lo mismo en SOL.
import { H, U } from "./formato";

export default function Grafico({ q, capital }: { q: [number, number, number | null][]; capital: number }) {
  if (q.length < 2) return <div className="vac">El gráfico aparece después de los primeros escaneos.</div>;
  const s0 = q.find((x) => x[2])?.[2];
  const A = q.map((x) => [x[0], x[1]] as const);
  const B = s0 ? q.filter((x) => x[2]).map((x) => [x[0], (capital * (x[2] as number)) / s0] as const) : [];
  const t0 = q[0][0], t1 = q.at(-1)![0] || t0 + 1;
  const ys = [...A, ...B].map((x) => x[1]);
  let a = Math.min(...ys), b = Math.max(...ys);
  const m = Math.max((b - a) * 0.15, 0.1);
  a -= m;
  b += m;
  const W = 1000, Hh = 230;
  const X = (t: number) => ((t - t0) / (t1 - t0 || 1)) * W;
  const Y = (v: number) => Hh - ((v - a) / (b - a)) * Hh;
  const pts = (z: readonly (readonly [number, number])[]) => z.map((p) => X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1)).join(" ");
  const last = A.at(-1)![1], up = last >= capital, c = up ? "var(--v)" : "var(--r)", hex = up ? "#4ff0b0" : "#ff7b66";
  const yl = [0, 1, 2, 3, 4].map((i) => U(b - ((b - a) * i) / 4));
  return (
    <>
      <div className="chart">
        <svg viewBox={`0 0 ${W} ${Hh}`} preserveAspectRatio="none" role="img" aria-label="Saldo simulado comparado con SOL">
          <defs>
            <linearGradient id="ga" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={hex} stopOpacity=".28" />
              <stop offset="1" stopColor={hex} stopOpacity="0" />
            </linearGradient>
          </defs>
          {[1, 2, 3].map((i) => (
            <line key={i} x1="0" x2={W} y1={(Hh * i) / 4} y2={(Hh * i) / 4} stroke="#17302a" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
          ))}
          <line x1="0" x2={W} y1={Y(capital)} y2={Y(capital)} stroke="#6d8880" strokeOpacity=".5" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
          <polygon fill="url(#ga)" points={`0,${Hh} ${pts(A)} ${W},${Hh}`} />
          {B.length > 0 && (
            <polyline fill="none" stroke="#6d8880" strokeWidth="1.5" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" points={pts(B)} />
          )}
          <polyline fill="none" stroke={c} strokeWidth="2.2" vectorEffect="non-scaling-stroke" style={{ filter: `drop-shadow(0 0 6px ${hex})` }} points={pts(A)} />
        </svg>
        <div className="yax">{yl.map((x, i) => <span key={i}>{x}</span>)}</div>
        <span className="tag" style={{ top: `${((Y(last) / Hh) * (250 - 24) + 6).toFixed(0)}px`, ...(up ? {} : { background: "var(--r)" }) }}>{U(last)}</span>
      </div>
      <div className="xax"><span>{H(t0)}</span><span>{H(t1)}</span></div>
    </>
  );
}
