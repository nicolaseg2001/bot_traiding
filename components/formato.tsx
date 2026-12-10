// Formatos y piezas chicas que usan todas las secciones del panel.
import type { Obs, Resultado } from "@/lib/tipos";

export const U = (x: number, d = 2) =>
  (x < 0 ? "-" : "") + "$" + Math.abs(x).toLocaleString("es-AR", { minimumFractionDigits: d, maximumFractionDigits: d });
export const S = (x: number, d = 2) => (x > 0 ? "+" : "") + U(x, d);
export const P = (x: number) => (x > 0 ? "+" : "") + x.toLocaleString("es-AR", { maximumFractionDigits: 1 }) + "%";
export const C = (x: number) => (x > 0.0001 ? "v" : x < -0.0001 ? "r" : "");
export const H = (t: number | null | undefined) =>
  t ? new Date(t * 1000).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
export const HM = (t: number | null | undefined) =>
  t ? new Date(t * 1000).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) : "—";
export const pr = (x: number) => "$" + (x < 0.01 ? Number(x).toPrecision(4) : x.toFixed(4));
export const ed = (m: number | null) => (m == null ? "—" : m < 60 ? m + " min" : m < 2880 ? Math.floor(m / 60) + " h" : Math.floor(m / 1440) + " d");
export const sn = (x: boolean) => (x ? "Sí" : "No");

export const hash = (s: string) => {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
};
export const col = (s: string) => `hsl(${Math.round(hash(s) * 360)} 70% 62%)`;

export const AG = ["FINDER", "AUDITOR", "JUDGE"];
export const TC: Record<string, string> = { COMPRA: "v", PASA: "v", VENTA: "z", VETO: "r", ESPERA: "a", SISTEMA: "g", DESCARTE: "g" };

type ConRes = Pick<Obs, "res">;
export const okN = (o: ConRes) => Object.values(o.res || {}).filter((x) => x[0] === "ok").length;
export const estado = (o: ConRes): Resultado[0] | "nuevo" => {
  const v = Object.values(o.res || {});
  return v.some((x) => x[0] === "veto") ? "veto" : v.some((x) => x[0] === "espera") ? "espera" : v.length ? "ok" : "nuevo";
};

/** Solo se enlazan páginas de DexScreener: un dato externo no puede meter un link cualquiera. */
export function Enlace({ url, children }: { url?: string; children: React.ReactNode }) {
  return url && /^https:\/\/dexscreener\.com\//.test(url) ? (
    <a href={url} target="_blank" rel="noopener noreferrer">{children}</a>
  ) : (
    <>{children}</>
  );
}

export function Sym({ s, url }: { s: string; url?: string }) {
  return (
    <span className="sym">
      <i style={{ background: col(s) }}>{String(s || "?")[0]}</i>
      {url ? <Enlace url={url}>{s}</Enlace> : s}
    </span>
  );
}

export const IconoRes = ({ est }: { est: Resultado[0] }) =>
  est === "ok" ? <span className="v" title="Aprobó">✓</span>
  : est === "espera" ? <span className="a" title="En espera">◷</span>
  : <span className="r" title="Vetó">✗</span>;

export function Tabla({ cab, vacio, children }: { cab: string[]; vacio: string; children: React.ReactNode[] }) {
  if (!children.length) return <div className="vac">{vacio}</div>;
  return (
    <table>
      <thead>
        <tr>
          {cab.map((x) => (
            <th key={x} className={x[0] === ">" ? "n" : undefined}>{x.replace(">", "")}</th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}
