"use client";
// Vista "Mi cuenta fomo": la cuenta real, solo lectura. El panel no compra ni vende con esta cuenta.
import { useState } from "react";
import type { Foto, PosicionFomo, VistaFomo } from "@/lib/tipos";
import { C, H, P, S, Sym, Tabla, U, pr } from "./formato";

const hace = (seg: number) =>
  seg < 90 ? "recién" : seg < 5400 ? `hace ${Math.round(seg / 60)} min` : seg < 172800 ? `hace ${Math.round(seg / 3600)} h` : `hace ${Math.round(seg / 86400)} d`;
const cuando = (t: number, ahora: number) => (t ? hace(ahora - t) : "sin leer");
const n = (x: number | null, f: (v: number) => string) => (x == null ? "—" : f(x));
const cant = (x: number) => x.toLocaleString("es-AR", { maximumFractionDigits: x < 1 ? 6 : x < 1000 ? 2 : 0 });
const suma = (xs: (number | null)[]) => xs.reduce<number>((s, x) => s + (x ?? 0), 0);

/** Números de la cabecera cuando se mira la cuenta real. */
export function CabeceraFomo({ f }: { f: VistaFomo }) {
  if (!f.configurado) return null;
  const real = suma(f.posiciones.filter((p) => !p.abierta).map((p) => p.realizada));
  const noReal = suma(f.posiciones.filter((p) => p.abierta).map((p) => p.noRealizada));
  const items: [string, string, string][] = [
    ["Valor", n(f.total, U), ""], ["Realizada", f.tP ? S(real) : "—", C(real)],
    ["Sin realizar", f.tP ? S(noReal) : "—", C(noReal)], ["Monedas", String(f.tenencias.length), ""],
  ];
  return <div className="hs">{items.map(([l, v, c]) => <div key={l}><small>{l}</small><b className={c}>{v}</b></div>)}</div>;
}

export default function CuentaFomo({ d, recargar }: { d: Foto; recargar: () => void }) {
  const f = d.fomo;
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);

  if (!f) return null;
  if (!f.configurado) return <SinConfigurar falta={f.falta} />;

  const actualizar = async () => {
    setOcupado(true);
    setMsg("Leyendo tu cuenta de fomo…");
    try {
      const r = await fetch("/fomo", { method: "POST", headers: { "X-Panel": "1" } });
      const j = await r.json().catch(() => ({}));
      setMsg(j.ok ? "Cuenta actualizada" : j.motivo || "No se pudo actualizar");
    } catch {
      setMsg("No se pudo actualizar");
    }
    setOcupado(false);
    recargar();
  };

  const abiertas = f.posiciones.filter((p) => p.abierta).sort((a, b) => (b.costo ?? 0) - (a.costo ?? 0));
  const cerradas = f.posiciones.filter((p) => !p.abierta).sort((a, b) => (b.hasta ?? 0) - (a.hasta ?? 0));
  const real = suma(cerradas.map((p) => p.realizada));
  const noReal = suma(abiertas.map((p) => p.noRealizada));
  const gan = cerradas.filter((p) => (p.realizada ?? 0) > 0).length;
  const esperaMin = Math.max(0, f.manualMin * 60 - (d.ahora - f.intento));
  const redes = Object.entries(f.porRed).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
  const gSim = d.total - d.capital;

  return (
    <div className="desk">
      <div className="col s4">
        <section className="pn">
          <div className="ph"><h2>Cuenta fomo</h2><span className="sub">@{f.usuario} · solo lectura</span><span className="rt">{cuando(f.tT, d.ahora)}</span></div>
          <div className="lab"><span>Valor de las tenencias</span><span>{f.completo === false ? "lista recortada" : ""}</span></div>
          <div className="big">{n(f.total, U)}</div>
          <div className="tri">
            <div><span className="lab">Realizada</span><b className={C(real)}>{f.tP ? S(real) : "—"}</b></div>
            <div><span className="lab">Sin realizar</span><b className={C(noReal)}>{f.tP ? S(noReal) : "—"}</b></div>
            <div><span className="lab">G / P</span><b>{f.tP ? `${gan} / ${cerradas.length - gan}` : "—"}</b></div>
          </div>
          {redes.length > 0 && (
            <div className="mini" style={{ marginTop: 10, flexWrap: "wrap", gap: 10, justifyContent: "flex-start" }}>
              {redes.map(([r, v]) => <span key={r}>{r} <b style={{ color: "var(--t)" }}>{U(v)}</b></span>)}
            </div>
          )}
          <div className="mini" style={{ marginTop: 10 }}>
            <span>operaciones {cuando(f.tP, d.ahora)}</span>
            <span>{f.creditos == null ? "" : `créditos fomoapi: ${f.creditos.toLocaleString("es-AR")}`}</span>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 12 }}>
            <button onClick={actualizar} disabled={ocupado || esperaMin > 0} title="Lee tenencias y operaciones ahora (gasta créditos de fomoapi)">
              {ocupado ? "Actualizando…" : esperaMin > 0 ? `Actualizar en ${Math.ceil(esperaMin / 60)} min` : "↻ Actualizar ahora"}
            </button>
            <span className="g" style={{ fontSize: 11 }}>{msg}</span>
          </div>
          {f.error && <div className="mini" style={{ marginTop: 8 }}><span className="r">{f.error}</span></div>}
          <div className="mini" style={{ marginTop: 10 }}>
            <span>Simulación del bot: {U(d.total)} ({P((100 * gSim) / d.capital)}) desde {U(d.capital)}</span>
          </div>
          <div className="mini" style={{ marginTop: 6 }}>
            <span className="a">Este panel solo lee tu cuenta: no compra ni vende con tu plata.</span>
          </div>
        </section>
      </div>

      <section className="pn s8">
        <div className="ph"><h2>Tenencias</h2><span className="sub">lo que tenés hoy en fomo</span><span className="rt">{f.tenencias.length} monedas</span></div>
        <div className="tb">
          <Tabla cab={["Moneda", "Red", ">Cantidad", ">Precio", ">Valor", ">24 h"]} vacio={f.tT ? "No hay monedas en la cuenta" : "Todavía no se leyó la cuenta. Tocá «Actualizar ahora» o esperá a la próxima lectura automática."}>
            {f.tenencias.map((t, i) => (
              <tr key={t.dir + t.red + i} title={t.dir}>
                <td><Sym s={t.sim} /></td><td className="g">{t.red}</td>
                <td className="n">{n(t.cant, cant)}</td><td className="n">{n(t.precio, pr)}</td>
                <td className="n"><b>{n(t.valor, U)}</b></td>
                <td className={`n ${C(t.var24 ?? 0)}`}>{n(t.var24, P)}</td>
              </tr>
            ))}
          </Tabla>
        </div>
      </section>

      <section className="pn s6">
        <div className="ph"><h2>Posiciones abiertas</h2><span className="sub">cuenta real</span><span className="rt">{abiertas.length} abiertas</span></div>
        <div className="tb">
          <Tabla cab={["Moneda", ">Costo", ">Entrada", ">Ahora", ">Sin realizar"]} vacio={f.tP ? "Sin posiciones abiertas" : "Todavía no se leyeron las operaciones"}>
            {abiertas.map((p) => <Fila key={p.id} p={p} abierta />)}
          </Tabla>
        </div>
      </section>

      <section className="pn s6">
        <div className="ph"><h2>Cerradas</h2><span className="sub">las más recientes que informa fomo</span><span className="rt">{cerradas.length} · {S(real)}</span></div>
        <div className="tb">
          <Tabla cab={["Moneda", ">Entrada", ">Salida", ">Resultado", "Cerrada"]} vacio={f.tP ? "Sin operaciones cerradas" : "Todavía no se leyeron las operaciones"}>
            {cerradas.map((p) => <Fila key={p.id} p={p} />)}
          </Tabla>
        </div>
      </section>
    </div>
  );
}

function Fila({ p, abierta }: { p: PosicionFomo; abierta?: boolean }) {
  // Sin precio de entrada = la moneda llegó por transferencia, no por compra.
  const entrada = p.entrada == null ? <span className="g" title="Llegó por transferencia, no por compra">transf.</span> : pr(p.entrada);
  if (abierta)
    return (
      <tr title={p.dir}>
        <td><Sym s={p.sim} /></td><td className="n">{n(p.costo, U)}</td><td className="n">{entrada}</td>
        <td className="n">{n(p.precio, pr)}</td><td className={`n ${C(p.noRealizada ?? 0)}`}><b>{n(p.noRealizada, S)}</b></td>
      </tr>
    );
  return (
    <tr title={p.dir}>
      <td><Sym s={p.sim} /></td><td className="n">{entrada}</td><td className="n">{n(p.salida, pr)}</td>
      <td className={`n ${C(p.realizada ?? 0)}`}><b>{n(p.realizada, S)}</b></td><td className="g">{p.hasta ? H(p.hasta) : "—"}</td>
    </tr>
  );
}

function SinConfigurar({ falta }: { falta: string[] }) {
  return (
    <div className="desk">
      <section className="pn s12">
        <div className="ph"><h2>Conectar tu cuenta de fomo</h2><span className="sub">solo lectura</span></div>
        <div style={{ fontSize: 13, lineHeight: 1.7, maxWidth: 760 }}>
          <p>fomo no tiene un inicio de sesión para apps de afuera. La cuenta se lee con <b>fomoapi.io</b>, que con tu usuario de fomo muestra tenencias y operaciones. No usa tu contraseña ni tu billetera, y este panel no puede comprar ni vender con tu plata.</p>
          <ol style={{ paddingLeft: 18, margin: "10px 0" }}>
            <li>Entrá a <b>fomoapi.io/dashboard</b> con tu email y copiá la clave gratis.</li>
            <li>En Vercel → bot_traiding → Settings → Environment Variables cargá <b>FOMOAPI_KEY</b> (la clave) y <b>FOMO_USUARIO</b> (tu usuario de fomo, sin @).</li>
            <li>Volvé a publicar (Deployments → Redeploy). En la próxima vuelta del motor se lee la cuenta.</li>
          </ol>
          <p className="a">Falta: {falta.join(" y ")}</p>
        </div>
      </section>
    </div>
  );
}
