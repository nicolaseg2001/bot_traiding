"use client";
// Panel principal: pide el estado al motor cada 5 s y dibuja todas las secciones.
import { useCallback, useEffect, useState } from "react";
import type { Foto } from "@/lib/tipos";
import Cuadre from "./Cuadre";
import CuentaFomo, { CabeceraFomo } from "./CuentaFomo";
import { C, H, HM, P, S, Sym, TC, Tabla, U, pr } from "./formato";
import Equipo from "./Equipo";
import Grafico from "./Grafico";
import Orbita from "./Orbita";
import Radar from "./Radar";

function Reloj() {
  const [t, setT] = useState("--:--:--");
  useEffect(() => {
    const f = () => setT(new Date().toISOString().slice(11, 19));
    f();
    const i = setInterval(f, 1000);
    return () => clearInterval(i);
  }, []);
  return <b>{t}<small>UTC</small></b>;
}

function Logo() {
  return (
    <div className="logo" aria-hidden="true">
      <svg width="34" height="34" viewBox="0 0 34 34">
        <ellipse cx="17" cy="17" rx="15" ry="7" fill="none" stroke="#4ff0b0" strokeOpacity=".5" />
        <ellipse cx="17" cy="17" rx="10" ry="4.5" fill="none" stroke="#4ff0b0" strokeOpacity=".8" />
        <circle cx="17" cy="17" r="3.2" fill="#ff7b66" />
        <circle cx="31" cy="15" r="1.6" fill="#4ff0b0" />
      </svg>
    </div>
  );
}

export default function Panel() {
  const [D, setD] = useState<Foto | null>(null);
  const [caido, setCaido] = useState(false);
  // Qué se mira: la simulación de $100 o la cuenta real de fomo (solo lectura). Se recuerda en este navegador.
  const [vista, setVista] = useState<"sim" | "fomo">("sim");
  useEffect(() => {
    if (localStorage.getItem("vista") === "fomo") setVista("fomo");
  }, []);
  const elegir = (v: "sim" | "fomo") => {
    setVista(v);
    localStorage.setItem("vista", v);
  };
  const real = vista === "fomo";

  const trae = useCallback(async () => {
    try {
      const r = await fetch("/api", { cache: "no-store" });
      if (r.status === 401) return location.assign("/login");
      if (!r.ok) throw new Error(String(r.status));
      setD(await r.json());
      setCaido(false);
    } catch {
      setCaido(true);
    }
  }, []);

  useEffect(() => {
    trae();
    const i = setInterval(trae, 5000);
    return () => clearInterval(i);
  }, [trae]);

  const acc = async (o: { a: string; mint?: string }) => {
    await fetch("/accion", { method: "POST", headers: { "X-Panel": "1" }, body: JSON.stringify(o) });
    trae();
  };

  const aviso = caido
    ? "El panel no puede leer el estado del simulador. Revisá la conexión o la base de datos en Supabase."
    : D ? [real ? "" : D.freno, D.error].filter(Boolean).join(" · ") : "";

  return (
    <main>
      <header>
        <Logo />
        <div>
          <div className="eye"><i></i><span>{D ? `${D.agentes.length} agentes · ${D.radar.length} monedas vigiladas · ${D.pos.length} abiertas` : "Agentes · liquidez · contrato · puntaje"}</span></div>
          <h1>MESA DE AGENTES <span className="sl">//</span> <span className="co">SOLANA DESK</span> {real ? <span className="pill pr">CUENTA REAL · SOLO LECTURA</span> : <span className="pill pafill">SIMULADO</span>}</h1>
          <div className="sub">{real ? "Tu cuenta de fomo leída con fomoapi.io · el panel no compra ni vende con tu plata" : "Sin dinero real · pares nuevos de DexScreener · cada moneda pasa por todos los agentes antes de comprar"}</div>
        </div>
        <span className="sp"></span>
        {D && (real ? D.fomo && <CabeceraFomo f={D.fomo} /> : <Cabecera d={D} />)}
        <div className="clock">
          <Reloj />
          <div>{!D ? "Conectando…" : D.scan && D.ahora - D.scan > 120 ? "EL MOTOR NO CORRE HACE " + Math.round((D.ahora - D.scan) / 60) + " MIN" : D.scan ? `ÚLTIMO ESCANEO HACE ${Math.max(0, Math.round(D.ahora - D.scan))} S` : "HACIENDO EL PRIMER ESCANEO…"}</div>
        </div>
      </header>
      <div className="tape">
        <span className="pill pr" style={{ background: "#ff7b66", color: "#1a0602" }}>● EN VIVO</span>
        <div className="tw">{D ? <Cinta d={D} /> : <div className="tr"><span>Conectando…</span></div>}</div>
        <span className="acts">
          <span className="vistas" role="group" aria-label="Qué cuenta mirar">
            <button className={real ? "" : "on"} aria-pressed={!real} onClick={() => elegir("sim")}>Simulación {D ? "$" + D.capital : ""}</button>
            <button className={real ? "on" : ""} aria-pressed={real} onClick={() => elegir("fomo")}>Mi cuenta fomo</button>
          </span>
          <a className="b" href="/datos.csv">CSV</a>
          {!real && <button onClick={() => acc({ a: "pausa" })}>{!D ? "…" : D.pausa ? "▶ Reanudar compras" : "❚❚ Pausar compras"}</button>}
        </span>
      </div>
      <div className="av" role="status">{aviso}</div>
      {D && (real ? <CuentaFomo d={D} recargar={trae} /> : <Escritorio d={D} cerrar={(mint) => acc({ a: "cerrar", mint })} rearmar={() => acc({ a: "rearmar" })} />)}
    </main>
  );
}

function Cabecera({ d }: { d: Foto }) {
  const g = d.total - d.capital, pg = (100 * g) / d.capital;
  const sp = d.sol && d.sol0 ? (d.sol / d.sol0 - 1) * 100 : null;
  const wr = d.n ? (100 * d.gan) / d.n : null;
  const items: [string, string, string][] = [
    ["Saldo", U(d.total), ""], ["Resultado", P(pg), C(g)],
    ["Frente a SOL", sp == null ? "—" : P(pg - sp), sp == null ? "" : C(pg - sp)],
    ["Ganadoras", wr == null ? "—" : wr.toFixed(0) + "%", ""],
  ];
  return <div className="hs">{items.map(([l, v, c]) => <div key={l}><small>{l}</small><b className={c}>{v}</b></div>)}</div>;
}

function Cinta({ d }: { d: Foto }) {
  const ev = d.ev.filter((x) => x[1] !== "SISTEMA").slice(0, 18);
  if (!ev.length) return <div className="tr"><span>Esperando la primera decisión de los agentes…</span></div>;
  const items = [...ev, ...ev].map((x, i) => (
    <span key={i}><b className={TC[x[1]] || ""}>{x[1]} {x[2]}</b>{x[3]} · {String(x[4]).slice(0, 60)}</span>
  ));
  return <div className="tr" style={{ "--dur": Math.max(30, d.ev.slice(0, 18).length * 6) + "s" } as React.CSSProperties}>{items}</div>;
}

function Escritorio({ d, cerrar, rearmar }: { d: Foto; cerrar: (mint: string) => void; rearmar: () => void }) {
  const g = d.total - d.capital, pg = (100 * g) / d.capital;
  const sp = d.sol && d.sol0 ? (d.sol / d.sol0 - 1) * 100 : null;
  const inv = d.pos.reduce((s, p) => s + p.usd, 0);
  const wr = d.n ? (100 * d.gan) / d.n : null;
  const cs = d.cerradas.filter((x) => x.ganancia > 0).sort((a, b) => b.ganancia - a.ganancia)[0];
  const sg = d.ev.find((x) => ["COMPRA", "VETO", "ESPERA", "PASA", "VENTA"].includes(x[1]));
  const vig = d.radar.filter((o) => o.m && !o.fin).length;
  const q = d.cerradas.slice(0, 40).reverse(), mx = Math.max(10, ...q.map((x) => Math.abs(x.pct)));
  const sum = d.cerradas.reduce((s, x) => s + x.ganancia, 0);
  const pe = d.cerradas.slice().sort((a, b) => a.ganancia - b.ganancia)[0];

  return (
    <div className="desk">
      <div className="col s4">
        <section className="pn">
          <div className="ph"><h2>Billetera</h2><span className="sub">simulada</span><span className="rt live">en vivo</span></div>
          <div className="lab"><span>Saldo total</span><span>resultado {P(pg)}</span></div>
          <div className={`big ${C(g)}`}>{U(d.total)}</div>
          <div className="today">
            <span className="g">INICIO</span><b>{U(d.capital)}</b><span className="g">→</span><b className={C(g)}>{U(d.total)}</b>
            <span className="sp"></span><span className={`pill ${g >= 0 ? "pafill" : "pr"}`}>{(d.total / d.capital).toFixed(2)}x</span>
          </div>
          <div className="tri">
            <div><span className="lab">Operaciones</span><b>{d.n}</b></div>
            <div><span className="lab">Ganadoras</span><b className={wr == null ? "" : wr >= 50 ? "v" : "r"}>{wr == null ? "—" : wr.toFixed(1) + "%"}</b></div>
            <div><span className="lab">G / P</span><b>{d.gan} / {d.n - d.gan}</b></div>
          </div>
          <div className="bar" title="Dinero invertido en posiciones abiertas">
            <i style={{ width: `${Math.min(100, (100 * inv) / Math.max(d.total, 0.01)).toFixed(1)}%` }} />
          </div>
          <div className="mini"><span>en uso {U(inv)} · disponible {U(d.caja)}</span><span>{sp == null ? "SOL sin datos" : "SOL " + P(sp)}</span></div>
          {d.n > 0 && d.n < 50 && (
            <div className="mini" style={{ marginTop: 8 }}><span className="a">Con menos de 50 operaciones el resultado no es concluyente</span></div>
          )}
        </section>
        <section className="pn">
          <div className="ph"><h2>Agentes</h2><span className="sub">qué revisó y qué frenó cada uno</span></div>
          <div className="tb">
            <Tabla cab={["#", "Agente", ">Revisó", ">Frenó", "Último"]} vacio="Sin agentes">
              {d.agentes.map((a, i) => (
                <tr key={a.n} title={a.d}>
                  <td className="g">{i + 1}</td><td><b className="v">{a.n}</b></td><td className="n">{a.rev}</td>
                  <td className={`n ${a.fren ? "a" : "g"}`}>{a.fren}</td>
                  <td><span className="g" style={{ display: "inline-block", maxWidth: 190, overflow: "hidden", textOverflow: "ellipsis", verticalAlign: "bottom" }}>{a.ult}</span></td>
                </tr>
              ))}
            </Tabla>
          </div>
        </section>
      </div>

      <section className="pn orb s8" aria-label="Órbita del radar: cada moneda vigilada en un anillo según cuántos agentes la aprobaron">
        <div className="ph">
          <h2>La órbita</h2><span className="sub">monedas vigiladas por aprobación</span>
          <span className="rt">{d.pausa ? <span className="a">COMPRAS PAUSADAS</span> : "adentro = más agentes de acuerdo"}</span>
        </div>
        <Orbita d={d} />
        {cs && (
          <div className="ov best">
            <div className="eye" style={{ color: "var(--a)" }}>Mejor operación</div>
            <b><span>{cs.sim}</span> <span className="v">{S(cs.ganancia)}</span></b>
            <div className="g">{P(cs.pct)} · {H(cs.cerrada)}</div>
          </div>
        )}
        {sg && (
          <div className="ov sig">
            <b className={TC[sg[1]]}>SEÑAL · {sg[2]} · {sg[1]}</b> <span className="g">{sg[3]} · {HM(sg[0])}</span>
            <div style={{ marginTop: 3 }}>{sg[4]}</div>
          </div>
        )}
        <div className="ov cnt">
          <span className="v">{vig}</span> en revisión · <span className="r">{d.descartadas ?? 0}</span> descartadas · <b>{d.pos.length}</b> compradas
        </div>
        <div className="leg">
          <span><i style={{ background: "var(--v)" }}></i>aprobó</span><span><i style={{ background: "var(--a)" }}></i>en espera</span>
          <span><i style={{ background: "var(--r)" }}></i>vetada</span><span><i style={{ background: "#fff" }}></i>comprada</span>
        </div>
      </section>

      <section className="pn s6">
        <div className="ph"><h2>Posiciones abiertas</h2><span className="sub">compras simuladas</span><span className="rt">{d.pos.length} abiertas · {U(inv)} invertido</span></div>
        {d.pos.length ? (
          <div className="cards">
            {d.pos.map((p) => {
              const pc = (p.precio / p.entrada - 1) * 100;
              return (
                <div key={p.mint} className={`card ${p.gan < 0 ? "neg" : ""}`}>
                  <span className={`pill ${p.cerrar ? "pa" : "pv"}`}>{p.cerrar ? "Cerrando" : "Abierta"}</span>
                  <span><Sym s={p.sim} url={p.url} /> <span className="g">{pr(p.entrada)} → {pr(p.precio)}</span> <b className={C(pc)}>{P(pc)}</b></span>
                  <span className={`pl ${C(p.gan)}`}>{S(p.gan)}</span>
                  <div className="ln">
                    <span>vale <b>{U(p.valor)}</b></span><span>invertido <b>{U(p.usd)}</b></span><span>liquidez <b>{U(p.liq, 0)}</b></span>
                    <span>desde <b>{H(p.t)}</b></span>
                    <span style={{ flex: 1, minWidth: 150 }}>{String(p.riesgo).replace("Riesgo principal: ", "")}</span>
                    <button onClick={() => cerrar(p.mint)}>{p.cerrar ? "Cerrando…" : "Cerrar"}</button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="vac">Todavía no compró. Es normal: los agentes rechazan casi todo.</div>
        )}
      </section>
      <section className="pn s6">
        <div className="ph">
          <h2>Evolución del saldo</h2>
          <span className="legend"><span><b className="v">━</b> tu saldo</span><span><b className="g">┅</b> lo mismo en SOL</span></span>
          <span className="rt"><span className={C(g)}>{S(g)}</span></span>
        </div>
        <Grafico q={d.eq} capital={d.capital} />
      </section>

      <Equipo d={d} rearmar={rearmar} />
      <Radar d={d} />

      <section className="pn s5">
        <div className="ph"><h2>Registro de decisiones</h2><span className="sub">cada paso de los agentes</span><span className="rt live">en vivo</span></div>
        <div className="trace">
          <Tabla cab={["Hora", "Decisión", "Moneda", "Agente", "Detalle"]} vacio="Sin decisiones todavía.">
            {d.ev.map((x, i) => (
              <tr key={`${x[0]}-${i}`}>
                <td className="g">{HM(x[0])}</td><td><b className={TC[x[1]] || ""}>{x[1].toLowerCase()}</b></td>
                <td>{x[2]}</td><td className="g">{x[3]}</td><td className="w" style={{ color: "var(--t)" }}>{x[4]}</td>
              </tr>
            ))}
          </Tabla>
        </div>
      </section>
      <section className="pn s4">
        <div className="ph"><h2>Operaciones cerradas</h2><span className="sub">ya descuentan costos</span></div>
        <div className="ft">
          {d.cerradas.length ? (
            d.cerradas.map((x, i) => (
              <div className="fr" key={`${x.mint}-${x.cerrada}-${i}`}>
                <span><Sym s={x.sim} url={x.url} /></span>
                <span><span className={`pill ${x.ganancia > 0 ? "pv" : "pr"}`}>{x.ganancia > 0 ? "Ganó" : "Perdió"}</span> <span className={C(x.ganancia)}>{P(x.pct)}</span></span>
                <b className={C(x.ganancia)}>{S(x.ganancia)}</b>
                <div className="m">{H(x.abierta)} → {H(x.cerrada)} · invertido {U(x.usd)} · cobrado {U(x.cobrado)} · {x.motivo}</div>
              </div>
            ))
          ) : (
            <div className="vac">Todavía no hay operaciones cerradas.</div>
          )}
        </div>
      </section>
      <section className="pn s3">
        <div className="ph"><h2>Resultados</h2><span className="sub">% por operación</span></div>
        {q.length ? (
          <>
            <div className="bars">
              <span className="z" style={{ top: "50%" }}></span>
              {q.map((x, i) => (
                <i
                  key={i} title={`${x.sim} ${P(x.pct)}`}
                  style={{
                    left: `${((i / q.length) * 100).toFixed(2)}%`, width: `calc(${(100 / q.length).toFixed(2)}% - 2px)`,
                    height: `${((Math.abs(x.pct) / mx) * 50).toFixed(1)}%`,
                    ...(x.pct < 0 ? { transform: "scaleY(-1)", transformOrigin: "bottom" } : {}),
                    background: x.pct >= 0 ? "var(--v)" : "var(--r)", opacity: 0.85,
                  }}
                />
              ))}
            </div>
            <div className="kv">
              <span>Total cerradas</span><b className={C(sum)}>{S(sum)}</b>
              <span>Mejor</span><b className="v">{cs ? `${cs.sim} ${S(cs.ganancia)}` : "—"}</b>
              <span>Peor</span><b className="r">{pe && pe.ganancia < 0 ? `${pe.sim} ${S(pe.ganancia)}` : "—"}</b>
              <span>Promedio</span><b className={C(sum)}>{S(sum / d.cerradas.length)}</b>
              <span>Costos supuestos</span><b className="g">{(d.fees.com * 100).toFixed(0)}% + {U(d.fees.red)}</b>
            </div>
          </>
        ) : (
          <div className="vac">Las barras aparecen cuando se cierre la primera operación.</div>
        )}
      </section>

      <Cuadre k={d.cuadre} />
    </div>
  );
}
