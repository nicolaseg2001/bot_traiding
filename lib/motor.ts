// ---------------- MOTOR ----------------
// Funciona por "vueltas": cada vuelta (POST /api/tick, disparada por Supabase cada 20 s) carga el estado desde Postgres,
// escanea monedas nuevas, vigila las posiciones abiertas, aplica los pedidos del panel y guarda todo de nuevo.
import "server-only";
import { Api } from "./api";
import { desgloseVenta, equilibrio, ESTAFA, FUN, impulso, prefiltro, ventaNeta } from "./agentes";
import {
  AGENTES, ATH_POR_ESCANEO, ESTRATEGIA, RAPIDA_MIN, RAPIDA_STOP, RAPIDA_TOMA, RAPIDA_TRAIL, CAPITAL, COMISION, COSTO_RED, costoRed, EDAD_MAX, ESPERA_MAX, FRENO_DIA, FRENO_FACTOR,
  FRENO_MIEDO, FRENO_SOL_24H, SIN_COMPRAS_MIEDO, HORARIO_CERRADO, LIQ_CAIDA, MAX_ABIERTAS, MAX_ENTRADAS_HORA, MAX_RADAR, MERCADO_S,
  normalizar, POSICION_PCT, PREFILTRO_REVISAR, RED_CARA, STOP, TOMA_1, TOMA_2, TRAIL, VUELTA_S, ZONA,
} from "./config";
import { esquema, soltarTurno, sql, tomarTurno } from "./db";
import type {
  Cadena, Cerrada, Contexto, Cuadre, Estado, EstadoMotor, Evento, Foto, Link, Mercado, Obs, Posicion, Resultado,
} from "./tipos";

const ahora = () => Date.now() / 1000;
const nombre = (e: unknown) => (e instanceof Error ? e.name : "Error");
const pct0 = (x: number) => `${Math.round(x * 100)}%`;
/** Fecha (AAAA-MM-DD) y hora local en la zona configurada, no en la del servidor. */
const local = () => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
};
const TIPO_EV: Record<Estado, string> = { ok: "PASA", espera: "ESPERA", veto: "VETO" };
const RAPIDA = ESTRATEGIA === "rapida";
/** Stop de la estrategia activa. */
const STOP_ACTUAL = RAPIDA ? RAPIDA_STOP : STOP;

/** Lo que el motor necesita recordar entre vueltas además del estado principal (antes vivía en memoria). */
interface Runtime {
  error: string; ultScan: number; ultGuardia: number; ctx: Contexto | null;
  rechazo: Record<string, [number, string]>; pref: Record<string, number>;
}

const nuevo = (): EstadoMotor => ({
  caja: CAPITAL, inicio: ahora(), sol0: null, sol: null, pausa: false, pos: {}, cerradas: [], obs: {},
  ag: Object.fromEntries(Object.keys(AGENTES).map((a) => [a, { rev: 0, fren: 0, ult: "Todavía sin actividad" }])),
  dia: null, dia0: CAPITAL, entradas: [], descartadas: [], costos: { com: 0, red: 0, imp: 0 }, costos_desde: ahora(),
});

export class Motor {
  S: EstadoMotor;
  error = "";
  ultScan = 0;
  ultGuardia = 0;
  ctx: Contexto | null = null;
  cupoAth = 0;
  rechazo: Record<string, [number, string]> = {}; // filtro en origen: monedas que no cumplen (se revisan a los 10 min)
  pref: Record<string, number> = {}; // conteo por motivo
  private eventos: Evento[] = []; // se escriben en la base al guardar
  private puntos: [number, number, number | null][] = [];

  /** Lee el estado guardado en Supabase (o arranca uno nuevo). */
  static async cargar(api = new Api()): Promise<Motor> {
    await esquema();
    const filas = await sql()<{ k: string; v: unknown }[]>`select k, v from kv where k in ('s', 'rt')`;
    const kv = Object.fromEntries(filas.map((f) => [f.k, f.v]));
    const M = new Motor((kv.s as EstadoMotor) ?? null, api);
    Object.assign(M, (kv.rt as Runtime) ?? {});
    return M;
  }

  constructor(guardado: EstadoMotor | null, private api: Api) {
    const S = (this.S = guardado ?? nuevo());
    if (!guardado) this.ev("SISTEMA", "", "", "Simulador creado");

    // Migraciones de datos guardados por versiones anteriores (igual que en la versión en Python)
    if (!S.cerradas.length && !Object.keys(S.pos).length && S.caja === 10.0) {
      S.caja = CAPITAL;
      S.dia0 = CAPITAL;
    }
    S.entradas ??= [];
    S.dia0 ??= S.caja;
    S.ag ??= {};
    for (const n of Object.keys(AGENTES)) S.ag[n] ??= { rev: 0, fren: 0, ult: "Todavía sin actividad" };
    S.descartadas ??= [];
    if (!S.costos) {
      // historial previo: se estima comisión y red (1 venta por operación); el deslizamiento no se guardó
      const k = { com: 0, red: 0, imp: 0 };
      for (const x of [...S.cerradas, ...Object.values(S.pos)]) {
        k.com += (x.usd - COSTO_RED) * COMISION;
        k.red += COSTO_RED;
        if (x.cobrado > 0) {
          k.com += ((x.cobrado + COSTO_RED) / (1 - COMISION)) * COMISION;
          k.red += COSTO_RED;
        }
      }
      S.costos = k;
      S.costos_desde = ahora();
    }
    for (const p of Object.values(S.pos)) p.stop = STOP_ACTUAL; // las posiciones abiertas también usan el stop actual
    for (const [mint, o] of Object.entries(S.obs)) {
      const r = o.res?.FINDER;
      if (o.fin && r && r[0] === "veto" && r[1].startsWith("Regla 1")) o.fin = false; // vetadas por la regla vieja: se revisan de nuevo
      else if (Object.values(o.res ?? {}).some((v) => v[0] === "veto")) this.descartar(mint);
    }
    // Direcciones de redes tipo Ethereum en minúsculas: une duplicados guardados por versiones anteriores
    const unir = <T,>(r: Record<string, T>) => {
      const out: Record<string, T> = {};
      for (const [k, v] of Object.entries(r)) out[normalizar(k)] ??= v;
      return out;
    };
    S.obs = unir(S.obs);
    S.pos = unir(S.pos);
    for (const [k, p] of Object.entries(S.pos)) p.mint = k;
    for (const x of S.cerradas) x.mint = normalizar(x.mint);
    S.descartadas = [...new Set(S.descartadas.map(normalizar))];
  }

  /** Una moneda vetada sale del radar y queda anotada para no volver a entrar. */
  descartar(mint: string) {
    delete this.S.obs[mint];
    if (!this.S.descartadas.includes(mint)) this.S.descartadas = [...this.S.descartadas, mint].slice(-5000);
  }

  gasto(com: number, red: number, imp: number) {
    const k = this.S.costos;
    k.com += com;
    k.red += red;
    k.imp += imp;
  }

  /** Las vueltas guardan todo junto al final (persistir); se deja para no cambiar la lógica copiada del Python. */
  guardar() {}

  /** Escribe en Supabase el estado, los eventos y los puntos del gráfico acumulados en esta vuelta. */
  async persistir() {
    const s = sql();
    const rt: Runtime = { error: this.error, ultScan: this.ultScan, ultGuardia: this.ultGuardia, ctx: this.ctx, rechazo: this.rechazo, pref: this.pref };
    await s.begin(async (tx) => {
      await tx`insert into kv ${tx([{ k: "s", v: tx.json(this.S as never) }, { k: "rt", v: tx.json(rt as never) }])}
               on conflict (k) do update set v = excluded.v`;
      if (this.eventos.length)
        await tx`insert into ev ${tx(this.eventos.map(([t, tipo, sim, agente, txt]) => ({ t, tipo, sim, agente, txt })))}`;
      if (this.puntos.length) await tx`insert into eq ${tx(this.puntos.map(([t, v, sol]) => ({ t, v, sol })))}`;
    });
    this.eventos = [];
    this.puntos = [];
  }

  /** Pedidos del panel (pausar, cerrar) que quedaron en cola: se aplican y se borran. */
  async aplicarAcciones() {
    const filas = await sql()<{ id: number; a: string; mint: string | null }[]>`delete from acciones returning id, a, mint`;
    for (const f of filas.sort((x, y) => Number(x.id) - Number(y.id))) this.accion(f.a, f.mint);
  }

  ev(tipo: string, sim: string, ag: string, txt: string) {
    this.eventos.push([ahora(), tipo, sim, ag, txt]);
    if (ag in this.S.ag) this.S.ag[ag].ult = `${sim}: ${txt}`;
  }

  /** Sin operaciones en la última hora nadie paga ese precio: vale 0 hasta que vuelva a operarse. */
  valor(p: Posicion) {
    return p.sin_ops ? 0 : ventaNeta(p.tokens, p.precio, p.liq, p.costo_red ?? COSTO_RED);
  }

  total() {
    return this.S.caja + Object.values(this.S.pos).reduce((s, p) => s + this.valor(p), 0);
  }

  freno() {
    const t = this.total(), { dia: hoy, hora: h } = local();
    if (this.S.dia !== hoy) {
      this.S.dia = hoy;
      this.S.dia0 = t;
    }
    if (t <= this.S.dia0 * (1 - FRENO_DIA)) return `Freno del día: perdió más de ${pct0(FRENO_DIA)} hoy`;
    const x = this.ctx; // mismo criterio que mercadoMalo(): un dato de más de 1 h no se usa
    if (x && ahora() - x.t < 3600 && x.miedo < SIN_COMPRAS_MIEDO)
      return `Miedo extremo (${x.miedo}/100, mínimo ${SIN_COMPRAS_MIEDO}): no compra hasta que el mercado mejore`;
    if (HORARIO_CERRADO[0] <= h && h < HORARIO_CERRADO[1])
      return `Fuera de horario: no compra entre las ${HORARIO_CERRADO[0]}:00 y las ${HORARIO_CERRADO[1]}:00`;
    return this.S.pausa ? "Pausado por vos" : "";
  }

  mercadoMalo() {
    const x = this.ctx; // si el dato tiene más de 1 h (la fuente falló), no se usa
    if (x && ahora() - x.t < 3600) {
      if (x.sol24 <= FRENO_SOL_24H)
        return `Freno de mercado: SOL ${x.sol24 >= 0 ? "+" : ""}${x.sol24.toFixed(1)}% en 24 h (límite ${FRENO_SOL_24H}%)`;
      if (x.miedo < FRENO_MIEDO) return `Freno de mercado: miedo extremo (${x.miedo}/100, mínimo ${FRENO_MIEDO})`;
    }
    return "";
  }

  aviso() {
    const f = this.freno();
    let m = f ? "" : this.mercadoMalo(); // si no compra, no tiene sentido avisar a qué tamaño compraría
    if (m) m += `: compra a ${pct0(FRENO_FACTOR)} del tamaño (${pct0(POSICION_PCT * FRENO_FACTOR)} del libro)`;
    return [f, m].filter(Boolean).join(" · ");
  }

  // --- escaneo ---
  async escanear() {
    let fallas = 0;
    this.cupoAth = ATH_POR_ESCANEO;
    if (!this.ctx || ahora() - this.ctx.t > MERCADO_S) {
      try {
        const antes = this.mercadoMalo();
        this.ctx = await this.api.general();
        const ya = this.mercadoMalo();
        if (Boolean(ya) !== Boolean(antes))
          this.ev("SISTEMA", "", "", ya ? ya + `: compra a ${pct0(FRENO_FACTOR)} del tamaño` : "Se levantó el freno de mercado: vuelve al tamaño normal");
      } catch {
        // sin dato nuevo se sigue con el último (vale 1 h)
      }
    }
    let nuevas: [string, Link[]][] = [];
    try {
      nuevas = await this.api.nuevas();
    } catch (e) {
      fallas = 1;
      this.error = `No se pudo leer la lista de monedas (${nombre(e)})`;
    }
    const O = this.S.obs;
    const ya = new Set([...this.S.cerradas.map((x) => x.mint), ...this.S.descartadas, ...Object.keys(this.S.pos)]);
    const t0 = ahora();
    this.rechazo = Object.fromEntries(Object.entries(this.rechazo).filter(([, v]) => t0 - v[0] < PREFILTRO_REVISAR));
    nuevas = nuevas.filter(([k]) => !(k in O) && !ya.has(k) && !(k in this.rechazo));
    if (nuevas.length) {
      try {
        const pm = await this.api.mercados(nuevas.map(([k]) => k));
        const ok: [string, Link[]][] = [];
        const compra = this.total() * POSICION_PCT;
        for (const [k, l] of nuevas) {
          const mot = costoRed(k) > RED_CARA * compra ? "red cara" : prefiltro(pm[k]);
          if (mot) {
            this.rechazo[k] = [t0, mot];
            this.pref[mot] = (this.pref[mot] ?? 0) + 1;
          } else {
            ok.push([k, l]);
            this.pref.entran = (this.pref.entran ?? 0) + 1;
          }
        }
        nuevas = ok;
      } catch (e) {
        nuevas = [];
        fallas++;
        this.error = `Falla de datos (${nombre(e)})`;
      }
    }
    for (const k of Object.keys(O).filter((k) => !O[k].fin && ahora() - O[k].t > ESPERA_MAX * 60)) {
      // No es un veto: sale del radar para dejar lugar, pero se vuelve a mirar en PREFILTRO_REVISAR s (puede cumplir más tarde)
      this.ev("DESCARTE", O[k].m ? O[k].m.simbolo : k.slice(0, 6), "FINDER",
        `${ESPERA_MAX} min en espera sin cumplir las reglas: deja lugar a otra y se vuelve a mirar en ${Math.round(PREFILTRO_REVISAR / 60)} min`);
      delete O[k];
      this.rechazo[k] = [ahora(), "espera vencida"];
    }
    for (const [mint, links] of nuevas) {
      if (!(mint in O) && !ya.has(mint))
        O[mint] = { t: ahora(), links, hist: [], res: {}, m: null, c: null, ct: 0, fin: false, rev: [], fren: [] };
    }
    const sobran = Object.keys(O).sort((a, b) => Number(!O[a].fin) - Number(!O[b].fin) || O[a].t - O[b].t);
    for (const k of sobran.slice(0, Math.max(0, sobran.length - MAX_RADAR))) delete O[k];
    const lista = Object.keys(O).filter((k) => !O[k].fin);
    let ms: Record<string, Mercado | null> = {};
    try {
      ms = await this.api.mercados(lista);
    } catch (e) {
      fallas++;
      this.error = `Falla de datos (${nombre(e)})`;
    }
    for (const [mint, m] of Object.entries(ms)) {
      try {
        if (m) await this.evaluar(mint, m);
      } catch (e) {
        fallas++;
        this.error = `Falla de datos (${nombre(e)})`;
      }
    }
    if (!fallas) this.error = "";
    this.ultScan = ahora();
    this.puntos.push([ahora(), this.total(), this.S.sol]);
  }

  async evaluar(mint: string, m: Mercado) {
    const o = this.S.obs[mint];
    if (!o) return;
    o.m = m;
    o.hist = [...o.hist, [ahora(), m.liq, m.precio] as [number, number, number]].slice(-70);
    if (m.sol) {
      this.S.sol = m.sol;
      this.S.sol0 ||= m.sol;
    }
    const res: Record<string, Resultado> = {};
    let c = o.c;
    if (m.edad && m.edad > EDAD_MAX) {
      // máximo histórico: se consulta cada 5 min por moneda y con cupo por escaneo
      if (ahora() - (o.at ?? 0) > 300 && this.cupoAth > 0) {
        this.cupoAth--;
        try {
          o.ath = await this.api.ath(m.par, m.red || "solana");
          o.at = ahora();
        } catch {
          /* se reintenta en el próximo escaneo */
        }
      }
      if (o.ath) m.ath = Math.max(o.ath, m.precio);
    }
    for (const [nom, fn] of FUN) {
      if (nom === "AUDITOR" && (c == null || ahora() - o.ct > 600)) {
        try {
          c = await this.api.cadena(mint, m.par);
          o.c = c;
          o.ct = ahora();
        } catch {
          res[nom] = ["espera", "El Auditor no recibió el informe de contrato"];
          break;
        }
      }
      res[nom] = fn(o, m, c as Cadena);
      if (res[nom][0] !== "ok") break;
    }
    if (this.S.obs[mint] !== o) return; // salió del radar mientras se esperaban los datos
    for (const [nom, [est, txt]] of Object.entries(res)) {
      const a = this.S.ag[nom];
      if (!o.rev.includes(nom)) {
        o.rev.push(nom);
        a.rev++;
      }
      if (est !== "ok" && !o.fren.includes(nom)) {
        o.fren.push(nom);
        a.fren++;
      }
      if (o.res[nom]?.[0] !== est) this.ev(TIPO_EV[est], m.simbolo, nom, txt);
    }
    o.res = Object.fromEntries(Object.entries(res).map(([k, v]) => [k, [...v] as Resultado]));
    if (Object.values(res).some((v) => v[0] === "veto")) return this.descartar(mint);
    if (res.JUDGE?.[0] !== "ok") return;
    // Estrategia rápida: además de pasar las reglas, el precio tiene que venir subiendo (se sigue mirando en cada escaneo)
    if (RAPIDA && impulso(o, m)) return;
    this.comprar(mint, m, res.JUDGE[1]);
  }

  comprar(mint: string, m: Mercado, riesgo: string) {
    const S = this.S;
    const pct = POSICION_PCT * (this.mercadoMalo() ? FRENO_FACTOR : 1);
    const usd = Math.round(this.total() * pct * 100) / 100;
    const t = ahora();
    S.entradas = S.entradas.filter((x) => x > t - 3600);
    if (mint in S.pos || this.freno() || Object.keys(S.pos).length >= MAX_ABIERTAS) return;
    if (S.entradas.length >= MAX_ENTRADAS_HORA) return;
    if (S.caja < usd) return;
    const cr = costoRed(mint);
    const neto = (usd - cr) * (1 - COMISION), r = m.liq / 2;
    S.caja -= usd;
    this.gasto((usd - cr) * COMISION, cr, (neto * neto) / (r + neto));
    const sim = (m.red || "solana") === "solana" ? m.simbolo : `${m.simbolo} (${m.red})`;
    S.pos[mint] = {
      mint, sim, costo_red: cr, url: m.url, par: m.par, usd, tokens: ((neto / m.precio) * r) / (r + neto),
      entrada: m.precio, precio: m.precio, liq: m.liq, liq0: m.liq, pico: m.precio, t: ahora(),
      stop: STOP_ACTUAL, vendido: 0, cobrado: 0, faltas: 0, riesgo, h5: [], cerrar: false,
    };
    S.entradas.push(t);
    S.obs[mint].fin = true;
    this.ev("COMPRA", sim, "STAGER",
      `${RAPIDA ? "Rápida: entra con el precio en suba. " : ""}Entrada $${usd.toFixed(2)}; stop ${STOP_ACTUAL}%; tamaño ${pct0(pct)} del libro${pct < POSICION_PCT ? " (mercado malo)" : ""}. ${riesgo}`);
    this.guardar();
  }

  // --- guardia: bucle propio, no espera al escaneo ---
  async vigilar() {
    const abiertas = Object.keys(this.S.pos);
    let ms: Record<string, Mercado | null> = {};
    try {
      // una sola consulta para todas las posiciones
      ms = await this.api.mercados(abiertas, Object.fromEntries(abiertas.filter((k) => k in this.S.pos).map((k) => [k, this.S.pos[k].par])));
    } catch {
      ms = {};
    }
    for (const mint of abiertas) {
      let p = this.S.pos[mint];
      if (!p) continue;
      let m: Mercado | null;
      try {
        // si la consulta conjunta no la trajo, se confirma de a una antes de contarla como faltante
        m = ms[mint] || (await this.api.mercado(mint, p.par));
      } catch (e) {
        this.error = `La guardia no pudo leer ${p.sim} (${nombre(e)})`; // error de red: no es una estafa
        continue;
      }
      p = this.S.pos[mint];
      if (p) this.revisar(mint, p, m);
    }
    this.ultGuardia = ahora();
  }

  revisar(mint: string, p: Posicion, m: Mercado | null) {
    this.S.ag.CLOSER.rev++;
    if (m == null) {
      p.faltas++;
      if (p.faltas >= 3) {
        p.liq = 0;
        this.cerrar(mint, "La liquidez desapareció: pérdida total de lo que quedaba");
      }
      return;
    }
    const t = ahora(), antes = p.sin_ops;
    Object.assign(p, { faltas: 0, precio: m.precio, liq: m.liq, sin_ops: m.compras + m.ventas === 0 });
    if (p.sin_ops !== Boolean(antes))
      this.ev("SISTEMA", p.sim, "CLOSER", p.sin_ops
        ? "Sin compras ni ventas en la última hora: se valúa en $0 y no se registran ventas"
        : "Volvió a operarse: se valúa otra vez a precio de mercado");
    if (p.cerrar && p.sin_ops) return this.cerrar(mint, "Cierre manual sin compradores: se cobra $0");
    if (p.sin_ops) return; // no se simulan ventas ni stops a un precio que nadie paga
    p.pico = Math.max(p.pico, m.precio);
    p.h5 = [...p.h5.filter((x) => x[0] > t - 300), [t, m.precio]];
    const pct = (p.precio / p.entrada - 1) * 100;
    if (p.cerrar) return this.cerrar(mint, "Cierre manual");
    // Retiro de liquidez (rug): el precio deja de significar algo, hay que salir con lo que quede
    if (p.liq < p.liq0 * (1 - LIQ_CAIDA / 100))
      return this.cerrar(mint, `La liquidez cayó ${(100 * (1 - p.liq / p.liq0)).toFixed(0)}% desde la compra: posible retiro del creador`);
    if (pct <= p.stop) return this.cerrar(mint, `Límite de pérdida (${pct.toFixed(0)}%); stop fijo`);
    if (RAPIDA) return this.salidaRapida(mint, p, pct, t);
    const venderParte = (vendido: number, etiqueta: string) => {
      const [v, ...k] = desgloseVenta(p.tokens / 2, p.precio, p.liq, p.costo_red ?? COSTO_RED);
      this.gasto(k[0], k[1], k[2]);
      p.tokens /= 2;
      p.vendido = Math.max(p.vendido, vendido);
      p.cobrado += v;
      this.S.caja += v;
      this.ev("VENTA", p.sim, "CLOSER", `Vendió ${etiqueta} con el precio +${pct.toFixed(0)}%: cobró $${v.toFixed(2)}`);
      this.guardar();
    };
    if (pct >= TOMA_1 && p.vendido < 50) venderParte(50, "50%");
    if (TOMA_2 && pct >= TOMA_2 && p.vendido >= 50 && p.vendido < 75) venderParte(75, "25%");
    if (p.vendido >= 50 && p.precio < p.pico * (1 - TRAIL / 100)) return this.cerrar(mint, `Cayó ${TRAIL}% desde el máximo`);
  }

  /** Estrategia rápida: compara el precio en cada vuelta y sale entero, sin ventas parciales.
   *  - Desde +RAPIDA_TOMA%: sigue al máximo y vende si cae RAPIDA_TRAIL% desde ahí (nunca debajo del equilibrio).
   *  - Si llegó a la mitad de la toma y vuelve al equilibrio: vende sin perder en vez de esperar al stop.
   *  - A los RAPIDA_MIN minutos vende igual: la plata quieta no rinde. */
  salidaRapida(mint: string, p: Posicion, pct: number, t: number) {
    const eq = equilibrio(p.usd, p.tokens, p.entrada, p.costo_red ?? COSTO_RED);
    const max = (p.pico / p.entrada - 1) * 100;
    const piso = eq + 1; // 1 punto arriba del equilibrio para cubrir el deslizamiento de la venta
    if (max >= RAPIDA_TOMA) {
      const sigue = Math.max(piso, ((p.pico * (1 - RAPIDA_TRAIL / 100)) / p.entrada - 1) * 100);
      if (pct <= sigue) return this.cerrar(mint, `Aseguró ganancia: llegó a +${max.toFixed(0)}% y bajó a +${pct.toFixed(0)}%`);
    } else if (max >= RAPIDA_TOMA / 2 && pct <= piso) {
      return this.cerrar(mint, `Llegó a +${max.toFixed(0)}% y volvió al equilibrio: sale sin perder`);
    }
    if ((t - p.t) / 60 >= RAPIDA_MIN)
      return this.cerrar(mint, `${RAPIDA_MIN} min sin despegar (${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%): libera la plata`);
  }

  cerrar(mint: string, motivo: string) {
    const p = this.S.pos[mint];
    delete this.S.pos[mint];
    const v = this.valor(p);
    this.S.caja += v;
    if (v > 0) {
      const [, com, red, imp] = desgloseVenta(p.tokens, p.precio, p.liq, p.costo_red ?? COSTO_RED);
      this.gasto(com, red, imp);
    }
    const g = p.cobrado + v - p.usd;
    this.S.cerradas.push({
      mint, sim: p.sim, url: p.url, abierta: p.t, cerrada: ahora(), usd: p.usd, cobrado: p.cobrado + v,
      ganancia: g, pct: (100 * g) / p.usd, motivo, riesgo: p.riesgo,
    });
    this.S.ag.CLOSER.fren++;
    this.ev("VENTA", p.sim, "CLOSER", `${motivo}. Resultado $${g >= 0 ? "+" : ""}${g.toFixed(2)}`);
    this.guardar();
  }

  accion(a: unknown, mint: unknown) {
    if (a === "pausa") {
      this.S.pausa = !this.S.pausa;
      this.ev("SISTEMA", "", "", this.S.pausa ? "Compras pausadas" : "Compras reanudadas");
    }
    if (a === "cerrar" && typeof mint === "string" && mint in this.S.pos) this.S.pos[mint].cerrar = true;
    this.guardar();
  }

  /** De dónde sale cada dólar: lo invertido, lo cobrado, lo que vale lo abierto y los costos pagados. */
  cuadre(): Cuadre {
    const S = this.S, C = S.cerradas, P = Object.values(S.pos);
    const est = (x: Cerrada) => x.pct <= -95 || ESTAFA.some((w) => x.motivo.toLowerCase().includes(w)); // perder casi todo de golpe no es un stop normal
    const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
    const todas = [...C, ...P];
    const inv = sum(todas, (x) => x.usd), cob = sum(todas, (x) => x.cobrado), ab = sum(P, (p) => this.valor(p));
    const malas = C.filter((x) => x.ganancia <= 0);
    return {
      capital: CAPITAL, invertido: inv, cobrado: cob, caja: S.caja, caja_dif: S.caja - (CAPITAL - inv + cob), abiertas: ab, saldo: S.caja + ab,
      ganadas: sum(C.filter((x) => x.ganancia > 0), (x) => x.ganancia),
      perdidas: sum(malas.filter((x) => !est(x)), (x) => x.ganancia),
      estafas: sum(malas.filter(est), (x) => x.ganancia), n_estafas: malas.filter(est).length,
      no_realizado: sum(P, (p) => p.cobrado + this.valor(p) - p.usd), sin_ops: P.filter((p) => p.sin_ops).length,
      costos: S.costos, costos_desde: S.costos_desde,
    };
  }

  async foto(): Promise<Foto> {
    const S = this.S, c = S.cerradas, s = sql();
    // Hasta ~400 puntos del gráfico (salteando parejo) más el último, calculado en la base para no traer miles de filas.
    const [eq, ev] = await Promise.all([
      s<{ t: number; v: number; sol: number | null }[]>`
        select t, v, sol from (
          select t, v, sol, row_number() over (order by t) as rn, count(*) over () as n from eq
        ) x where (rn - 1) % greatest(1, n / 400) = 0 or rn = n order by t`,
      s<{ t: number; tipo: string; sim: string; agente: string; txt: string }[]>`
        select t, tipo, sim, agente, txt from ev order by id desc limit 150`,
    ]);
    return {
      ahora: ahora(), capital: CAPITAL, total: this.total(), caja: S.caja, inicio: S.inicio, freno: this.aviso(), filtro: this.pref,
      pausa: S.pausa, error: this.error, mercado: this.ctx, cuadre: this.cuadre(), scan: this.ultScan, guardia: this.ultGuardia,
      sol: S.sol, sol0: S.sol0, eq: eq.map((r) => [r.t, r.v, r.sol]),
      agentes: Object.entries(AGENTES).map(([n, d]) => ({ n, d, ...S.ag[n] })),
      pos: Object.values(S.pos).map((p) => ({ ...p, valor: this.valor(p), gan: p.cobrado + this.valor(p) - p.usd })),
      cerradas: [...c].reverse().slice(0, 200), n: c.length, descartadas: S.descartadas.length,
      gan: c.filter((x) => x.ganancia > 0).length, fees: { com: COMISION, red: COSTO_RED },
      radar: Object.entries(S.obs).map(([k, o]) => ({ mint: k, res: o.res, m: o.m, c: o.c, fin: o.fin, t: o.t })),
      ev: ev.map((r) => [r.t, r.tipo, r.sim, r.agente, r.txt] as Evento),
    };
  }
}

/** Una vuelta completa del motor. Devuelve qué hizo (para el registro de Vercel). */
export async function vuelta(): Promise<{ ok: boolean; motivo: string; ms: number }> {
  const t0 = Date.now();
  await esquema();
  if (!(await tomarTurno(90))) return { ok: false, motivo: "otra vuelta está trabajando", ms: Date.now() - t0 };
  try {
    const M = await Motor.cargar();
    await M.aplicarAcciones();
    const hacer: Promise<void>[] = [M.vigilar()];
    // El escaneo va cada VUELTA_S; si el cron llega un poco antes de tiempo se espera a la próxima.
    if (ahora() - M.ultScan >= VUELTA_S - 3) hacer.push(M.escanear());
    for (const r of await Promise.allSettled(hacer))
      if (r.status === "rejected") M.error = `Error interno: ${nombre(r.reason)}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`;
    // Segunda pasada de la guardia si el escaneo tardó: las posiciones abiertas no quedan 20 s sin mirar.
    if (Object.keys(M.S.pos).length && ahora() - M.ultGuardia >= 5) await M.vigilar().catch(() => {});
    await M.aplicarAcciones(); // lo que se pidió desde el panel mientras corría la vuelta
    await M.persistir();
    return { ok: true, motivo: "vuelta completa", ms: Date.now() - t0 };
  } finally {
    await soltarTurno();
  }
}

/** Pedido del panel: queda en cola y, si el motor está libre, se aplica enseguida. */
export async function pedir(a: string, mint: string | null) {
  await esquema();
  await sql()`insert into acciones (a, mint) values (${a}, ${mint})`;
  if (!(await tomarTurno(20))) return; // lo aplica la vuelta en curso antes de guardar
  try {
    const M = await Motor.cargar();
    await M.aplicarAcciones();
    await M.persistir();
  } finally {
    await soltarTurno();
  }
}
