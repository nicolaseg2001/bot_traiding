"use client";
// Radar de monedas: tabla con lo que dijo cada agente; tocando una fila se ven todos los datos.
import { Fragment, useState } from "react";
import type { Foto } from "@/lib/tipos";
import { AG, Enlace, IconoRes, P, Sym, Tabla, U, ed, estado, okN, pr, sn } from "./formato";

type Fila = Foto["radar"][number];
const ST = { ok: ["pv", "Aprobada"], espera: ["pa", "Espera"], veto: ["pr", "Vetada"], nuevo: ["pg", "Nueva"] } as const;

function Detalle({ o }: { o: Fila }) {
  const m = o.m!, c = o.c;
  const d: [string, React.ReactNode][] = [
    ["Nombre", m.nombre], ["Red", m.red || "solana"], ["Contrato", o.mint], ["Mercado", m.dex], ["Valor total", U(m.fdv, 0)],
    ["Cambio 5 min", P(m.c5)], ["Cambio 1 hora", P(m.c1h)], ["Compras / ventas 1 h", `${m.compras} / ${m.ventas}`], ["Volumen 1 h", U(m.vol, 0)],
  ];
  if (c)
    d.push(
      ["Riesgo RugCheck", c.riesgo ?? "—"], ["Liquidez bloqueada", c.lp == null ? "—" : c.lp.toFixed(0) + "%"], ["10 mayores", c.top10 + "%"],
      ["Creador", (c.dev ?? "—") + "%"], ["Billeteras vinculadas", c.insiders + "%"], ["Dueños", c.holders ?? "—"],
      ["Puede emitir más", sn(c.emitir)], ["Puede congelar", sn(c.congelar)],
    );
  else d.push(["Contrato", "Se revisa cuando pasa los primeros filtros"]);
  return (
    <tr className="det">
      <td colSpan={9 + AG.length}>
        <dl>
          {d.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}
          {Object.keys(o.res).map((a) => <div key={a}><dt>{a}</dt><dd>{o.res[a][1]}</dd></div>)}
        </dl>
        <Enlace url={m.url}>Ver en DexScreener ↗</Enlace>
      </td>
    </tr>
  );
}

export default function Radar({ d }: { d: Foto }) {
  const [ab, setAb] = useState<string | null>(null);
  const rr = d.radar.filter((o) => o.m).sort((a, b) => Number(a.fin) - Number(b.fin) || okN(b) - okN(a) || b.m!.liq - a.m!.liq);
  const f = d.filtro || {};
  const no = Object.entries(f).filter(([k]) => k !== "entran").sort((x, y) => y[1] - x[1]);
  const alternar = (mint: string) => setAb((x) => (x === mint ? null : mint));

  return (
    <section className="pn s12">
      <div className="ph">
        <h2>Radar de monedas</h2>
        <span className="sub">tocá una fila para ver todos sus datos · las que esperan se vuelven a revisar en cada escaneo</span>
        <span className="rt">
          <span className="v">aprobadas {rr.filter((o) => estado(o) === "ok").length}</span> ·{" "}
          <span className="a">espera {rr.filter((o) => estado(o) === "espera").length}</span> ·{" "}
          <span className="r">descartadas {d.descartadas ?? 0}</span>
          {` · filtro en origen: ${f.entran || 0} entraron, ${no.reduce((t, x) => t + x[1], 0)} no cumplían`}
          {no.length ? ` (${no.slice(0, 3).map(([k, v]) => k + " " + v).join(", ")})` : ""}
        </span>
      </div>
      <div className="tb">
        <Tabla cab={["Moneda", ">Edad", ">Precio", ">Liquidez", ">Ops. 1 h", ...AG.map((a) => a.slice(0, 5)), "Estado", "Acuerdo", "Motivo"]} vacio="Buscando monedas…">
          {rr.map((o) => {
            const m = o.m!, u = Object.values(o.res).at(-1), e = estado(o), n = okN(o);
            return (
              <Fragment key={o.mint}>
                <tr
                  className="x" tabIndex={0} aria-expanded={ab === o.mint}
                  onClick={(ev) => !(ev.target as HTMLElement).closest("a") && alternar(o.mint)}
                  onKeyDown={(ev) => ev.key === "Enter" && alternar(o.mint)}
                >
                  <td><Sym s={m.simbolo} />{m.red && m.red !== "solana" ? <> <span className="g">{m.red}</span></> : null}</td>
                  <td className="n">{ed(m.edad)}</td>
                  <td className="n">{pr(m.precio)}</td>
                  <td className="n">{U(m.liq, 0)}</td>
                  <td className="n">{m.compras + m.ventas}</td>
                  {AG.map((a) => (
                    <td key={a} className="dots">{o.res[a] ? <IconoRes est={o.res[a][0]} /> : <span className="g">·</span>}</td>
                  ))}
                  <td><span className={`pill ${ST[e][0]}`}>{ST[e][1]}</span></td>
                  <td>
                    <span className="cbar">
                      <i style={{ width: `${(100 * n) / AG.length}%`, background: e === "veto" ? "var(--r)" : e === "espera" ? "var(--a)" : "var(--v)" }} />
                    </span>{" "}
                    <span className="g">{n}/{AG.length}</span>
                  </td>
                  <td className="w">{u ? u[1] : ""}</td>
                </tr>
                {ab === o.mint && <Detalle o={o} />}
              </Fragment>
            );
          })}
        </Tabla>
      </div>
    </section>
  );
}
