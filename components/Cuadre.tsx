// Cuadre de la plata: de dónde sale cada dólar del saldo.
import type { Cuadre as K } from "@/lib/tipos";
import { C, H, S, U } from "./formato";

const F = ({ l, v, cl = "", t }: { l: string; v: string; cl?: string; t?: string }) => (
  <><span title={t}>{l}</span><b className={cl}>{v}</b></>
);
const Tot = ({ l, v, cl = "" }: { l: string; v: string; cl?: string }) => (
  <><span className="tot">{l}</span><b className={`tot ${cl}`}>{v}</b></>
);

export default function Cuadre({ k }: { k: K }) {
  const c = k.costos, ct = c.com + c.red + c.imp, res = k.ganadas + k.perdidas + k.estafas + k.no_realizado;
  return (
    <section className="pn s12">
      <div className="ph">
        <h2>Cuadre de la plata</h2>
        <span className="sub">de dónde sale cada dólar del saldo</span>
        <span className="rt">
          {Math.abs(k.caja_dif) < 0.01 ? <span className="v">✓ cuadra al centavo</span> : <span className="r">no cuadra: diferencia {S(k.caja_dif)}</span>}
        </span>
      </div>
      <div className="cua">
        <div>
          <h3>1 · Movimientos de caja</h3>
          <div className="kv">
            <F l="Capital inicial" v={U(k.capital)} />
            <F l="− Pagado en compras" v={U(-k.invertido)} cl="r" />
            <F l="+ Cobrado en ventas" v={U(k.cobrado)} cl="v" />
            <Tot l="= Caja disponible" v={U(k.caja)} />
            <F l="+ Posiciones abiertas (si se vendieran ahora)" v={U(k.abiertas)} t="Lo que se cobraría vendiendo hoy, ya con comisión, red y deslizamiento" />
            <Tot l="= Saldo" v={U(k.saldo)} cl={C(k.saldo - k.capital)} />
          </div>
          {k.sin_ops > 0 && (
            <div className="nota">
              <span className="a">{k.sin_ops} posición{k.sin_ops > 1 ? "es" : ""} sin compras ni ventas en 1 h:</span> cuenta $0 hasta que vuelva a operarse.
            </div>
          )}
        </div>
        <div>
          <h3>2 · Resultado por tipo</h3>
          <div className="kv">
            <F l="Ganancias cerradas" v={S(k.ganadas)} cl={C(k.ganadas)} />
            <F l="Pérdidas por stop o salida normal" v={S(k.perdidas)} cl={C(k.perdidas)} />
            <F l={`Pérdidas por estafa o retiro de liquidez (${k.n_estafas})`} v={S(k.estafas)} cl={C(k.estafas)} />
            <F l="Abiertas, todavía sin cerrar" v={S(k.no_realizado)} cl={C(k.no_realizado)} t="Lo cobrado en ventas parciales más lo que valen hoy, menos lo invertido" />
            <Tot l="= Resultado total" v={S(res)} cl={C(res)} />
          </div>
        </div>
        <div>
          <h3>3 · Costos pagados</h3>
          <div className="kv">
            <F l="Comisiones (1% por lado)" v={U(c.com)} />
            <F l="Red (fijo por orden)" v={U(c.red)} />
            <F l="Deslizamiento (precio peor por liquidez)" v={U(c.imp)} />
            <Tot l="Total de costos" v={U(ct)} cl="a" />
            <F l="Órdenes fallidas" v="0" cl="g" t="En simulado toda orden se completa; en real hay que contarlas aparte" />
          </div>
          <div className="nota">
            Los costos ya están restados del resultado: se muestran para ver cuánto se llevaron. Exactos desde {H(k.costos_desde)}; antes, comisión y red estimadas y deslizamiento no registrado.
          </div>
        </div>
      </div>
    </section>
  );
}
