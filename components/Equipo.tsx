// Equipo: régimen del mercado, examen de cada jugada, apagado del Escudo y parte del día.
import { NOMBRE_REGIMEN } from "@/lib/regimen";
import type { Foto } from "@/lib/tipos";
import { C, H, P, Tabla } from "./formato";

export default function Equipo({ d, rearmar }: { d: Foto; rearmar: () => void }) {
  const e = d.equipo, m = d.mercado;
  return (
    <>
      <section className="pn s8">
        <div className="ph">
          <h2>Laboratorio</h2><span className="sub">pruebas en la sombra, con precios reales y costos, sin tocar el saldo</span>
          <span className="rt">{e.abiertas} pruebas abiertas</span>
        </div>
        <div className="tb">
          <Tabla cab={["Jugada", ">Pruebas", ">Acierto", ">Por operación", ">Libro", ">Tener SOL", ">Caída máx.", "Examen"]} vacio="La primera corrección sale en la próxima vuelta del motor.">
            {e.examen.map((v) => (
              <tr key={v.jugada}>
                <td><b>{v.jugada}</b></td>
                <td className="n">{v.n}</td>
                <td className="n">{v.n ? v.acierto.toFixed(0) + "%" : "—"}</td>
                <td className={`n ${v.n ? C(v.media) : ""}`}>{v.n ? P(v.media) : "—"}</td>
                <td className={`n ${v.n ? C(v.bot) : ""}`}>{v.n ? P(v.bot) : "—"}</td>
                <td className="n">{v.n ? P(v.sol) : "—"}</td>
                <td className="n">{v.n ? v.dd.toFixed(1) + "%" : "—"}</td>
                <td className="w"><span className={`pill ${v.aprobada ? "pv" : "pa"}`}>{v.aprobada ? "Aprobada" : "No aprobada"}</span> <span className="g">{v.motivo}</span></td>
              </tr>
            ))}
          </Tabla>
        </div>
      </section>
      <section className="pn s4">
        <div className="ph"><h2>Coordinador</h2><span className="sub">qué decidió el equipo</span></div>
        <div className="kv">
          <span>Mercado</span><b>{m?.regimen ? NOMBRE_REGIMEN[m.regimen] : "sin datos"}</b>
          <span>Jugada en uso</span><b className={e.jugada ? "v" : "a"}>{e.jugada ?? "ninguna"}</b>
        </div>
        {m?.motivo && <div className="mini"><span>{m.motivo}</span></div>}
        {e.apagado && (
          <div style={{ marginTop: 10 }}>
            <p className="r">{e.apagado}</p>
            <button onClick={() => confirm("¿Rearmar las compras simuladas? El freno total se vuelve a medir desde el saldo de ahora.") && rearmar()}>Rearmar compras</button>
          </div>
        )}
        {e.parte ? (
          <details style={{ marginTop: 10 }}>
            <summary>Parte del día · {H(e.parte.t)}</summary>
            <p style={{ whiteSpace: "pre-wrap", fontSize: 12, lineHeight: 1.5 }}>{e.parte.texto}</p>
          </details>
        ) : <div className="vac">El primer parte sale a las 9.</div>}
      </section>
    </>
  );
}
