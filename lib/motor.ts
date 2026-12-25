// ---------------- MOTOR ----------------
// Funciona por "vueltas": cada vuelta (POST /api/tick, disparada por Supabase cada 20 s) carga el estado desde Postgres,
// escanea monedas nuevas, vigila las posiciones abiertas, aplica los pedidos del panel y guarda todo de nuevo.
import "server-only";
import { Api } from "./api";
import { desgloseVenta, ESTAFA, FUN, impulso, prefiltro, ventaNeta } from "./agentes";
import {
  AGENTES, ATH_POR_ESCANEO, CAPITAL, COMISION, COSTO_RED, costoRed, EDAD_MAX, ESPERA_MAX, ESTRATEGIA, EXAMEN_OBLIGATORIO, EXAMEN_S,
  FRENO_DIA, FRENO_TOTAL, HORARIO_CERRADO, JUGADAS, MAX_RADAR, MERCADO_S, normalizar, PARTE_HORA, POSICION_PCT, PRECIO_VIEJO_S, PREFILTRO_REVISAR,
  RED_CARA, REGIMEN_FACTOR, SIN_COMPRAS_MIEDO, VUELTA_S, ZONA,
} from "./config";
import { esquema, soltarTurno, sql, tomarTurno } from "./db";
import { escudo } from "./escudo";
import { elegir, examinar, firma, labAbrir, labNuevo, labPares, labRevisar } from "./laboratorio";
import { mandarTelegram } from "./parte";
import { abrir, salida } from "./posicion";
import { NOMBRE_REGIMEN, type Regimen } from "./regimen";
import type {
  Cadena, Cerrada, Contexto, Cuadre, Estado, EstadoMotor, Evento, Foto, LabEstado, Link, Mercado, Obs, OpLab, Posicion, Resultado, Veredicto,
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
/** Jugada con que se compró; las posiciones anteriores al laboratorio usan la estrategia de config. */
const jugadaDe = (p: Posicion) => (p.jugada && p.jugada in JUGADAS ? p.jugada : ESTRATEGIA);

/** Lo que el motor necesita recordar entre vueltas además del estado principal (antes vivía en memoria). */
interface Runtime {
  error: string; ultScan: number; ultGuardia: number; ctx: Contexto | null;
  rechazo: Record<string, [number, string]>; pref: Record<string, number>;
  examen: Veredicto[]; ultExamen: number; bloqueos: Record<string, number>; parte: { t: number; texto: string } | null; parteDia: string;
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
  lab: LabEstado = labNuevo();
  examen: Veredicto[] = []; // último examen de cada jugada
  ultExamen = 0;
  bloqueos: Record<string, number> = {}; // qué frenó el ESCUDO y cuántas veces, desde el último parte
  parte: { t: number; texto: string } | null = null;
  parteDia = "";
  private pruebasCerradas: OpLab[] = []; // se escriben en la base al guardar
  private eventos: Evento[] = []; // se escriben en la base al guardar
  private puntos: [number, number, number | null][] = [];

  /** Lee el estado guardado en Supabase (o arranca uno nuevo). */
  static async cargar(api = new Api()): Promise<Motor> {
    await esquema();
    const filas = await sql()<{ k: string; v: unknown }[]>`select k, v from kv where k in ('s', 'rt', 'lab')`;
    const kv = Object.fromEntries(filas.map((f) => [f.k, f.v]));
    const M = new Motor((kv.s as EstadoMotor) ?? null, api);
    Object.assign(M, (kv.rt as Runtime) ?? {});
    M.lab = (kv.lab as LabEstado) ?? labNuevo();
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
    S.maximo ??= Math.max(CAPITAL, this.total());
    S.apagado ??= "";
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
    for (const p of Object.values(S.pos)) p.stop = JUGADAS[jugadaDe(p)].stop; // las posiciones abiertas también usan el stop actual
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
    const rt: Runtime = { error: this.error, ultScan: this.ultScan, ultGuardia: this.ultGuardia, ctx: this.ctx, rechazo: this.rechazo, pref: this.pref,
      examen: this.examen, ultExamen: this.ultExamen, bloqueos: this.bloqueos, parte: this.parte, parteDia: this.parteDia };
    await s.begin(async (tx) => {
      await tx`insert into kv ${tx([{ k: "s", v: tx.json(this.S as never) }, { k: "rt", v: tx.json(rt as never) }, { k: "lab", v: tx.json(this.lab as never) }])}
               on conflict (k) do update set v = excluded.v`;
      if (this.eventos.length)
        await tx`insert into ev ${tx(this.eventos.map(([t, tipo, sim, agente, txt]) => ({ t, tipo, sim, agente, txt })))}`;
      if (this.pruebasCerradas.length) await tx`insert into lab ${tx(this.pruebasCerradas as never[])}`;
      if (this.puntos.length) await tx`insert into eq ${tx(this.puntos.map(([t, v, sol]) => ({ t, v, sol })))}`;
    });
    this.eventos = [];
    this.puntos = [];
    this.pruebasCerradas = [];
  }

  /** Pedidos del panel (pausar, cerrar, rearmar) que quedaron en cola: se aplican y se borran. */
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

  /** ESCUDO: motivo por el que ahora no se compra nada, o "". Lo que ya está abierto se sigue vigilando igual. */
  freno() {
    const S = this.S, t = this.total(), { dia: hoy, hora: h } = local();
    if (S.dia !== hoy) {
      S.dia = hoy;
      S.dia0 = t;
    }
    S.maximo = Math.max(S.maximo ?? CAPITAL, t);
    if (!S.apagado && t <= S.maximo * (1 - FRENO_TOTAL)) {
      S.apagado = `Apagado: el saldo cayó ${pct0(1 - t / S.maximo)} desde su máximo (límite ${pct0(FRENO_TOTAL)}). No compra hasta que lo rearmes`;
      this.ev("SISTEMA", "", "ESCUDO", S.apagado);
    }
    if (S.apagado) return S.apagado;
    if (t <= S.dia0 * (1 - FRENO_DIA)) return `Freno del día: perdió ${pct0(FRENO_DIA)} o más hoy`;
    const r = this.regimen();
    if (!r) return "Sin datos del mercado: no compra a ciegas";
    if (!REGIMEN_FACTOR[r]) return `Mercado en ${NOMBRE_REGIMEN[r]} (${this.ctx!.motivo}): no compra`;
    if (this.ctx!.miedo < SIN_COMPRAS_MIEDO)
      return `Miedo extremo (${this.ctx!.miedo}/100, mínimo ${SIN_COMPRAS_MIEDO}): no compra hasta que el mercado mejore`;
    if (this.cerrado(h)) return `Fuera de horario: no compra entre las ${HORARIO_CERRADO[0]}:00 y las ${HORARIO_CERRADO[1]}:00`;
    return S.pausa ? "Pausado por vos" : "";
  }

  cerrado(h = local().hora) {
    return HORARIO_CERRADO[0] <= h && h < HORARIO_CERRADO[1];
  }

  /** VIGÍA: régimen actual, o null si el dato tiene más de 1 h (la fuente falló). */
  regimen(): Regimen | null {
    const x = this.ctx;
    return x?.regimen && ahora() - x.t < 3600 ? x.regimen : null;
  }

  /** ESTRATEGA: con qué jugada se compra ahora (null = con ninguna) y por qué. */
  plan(): { jugada: string | null; motivo: string } {
    if (!EXAMEN_OBLIGATORIO) return { jugada: ESTRATEGIA, motivo: "examen desactivado en config: usa la estrategia fija" };
    const r = this.regimen();
    return r ? elegir(this.examen, r) : { jugada: null, motivo: "sin datos del mercado" };
  }

  /** Tamaño de una compra ahora, en dólares. */
  tamano(r: Regimen | null = this.regimen()) {
    return Math.round(this.total() * POSICION_PCT * ((r && REGIMEN_FACTOR[r]) || 0.5) * 100) / 100;
  }

  aviso() {
    const f = this.freno(), r = this.regimen(), pl = this.plan();
    const chico = !f && pl.jugada && r && REGIMEN_FACTOR[r] < 1 ? `Mercado ${NOMBRE_REGIMEN[r]} (${this.ctx!.motivo}): compra a ${pct0(REGIMEN_FACTOR[r])} del tamaño` : "";
    return [f, pl.jugada ? "" : `No compra: ${pl.motivo}`, chico].filter(Boolean).join(" · ");
  }

  // --- escaneo ---
  async escanear() {
    let fallas = 0;
    this.cupoAth = ATH_POR_ESCANEO;
    if (!this.ctx?.regimen || ahora() - this.ctx.t > MERCADO_S) {
      try {
        const antes = this.ctx?.regimen;
        this.ctx = await this.api.general();
        const r = this.ctx.regimen!;
        this.S.ag.VIGIA.rev++;
        if (!REGIMEN_FACTOR[r]) this.S.ag.VIGIA.fren++;
        if (r !== antes) this.ev("SISTEMA", "", "VIGIA", `Régimen ${NOMBRE_REGIMEN[r]}: ${this.ctx.motivo}. Tamaño de compra ${pct0(REGIMEN_FACTOR[r])}`);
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
    // Las jugadas con impulso, además de pasar las reglas, piden que el precio venga subiendo (se sigue mirando en cada escaneo)
    const conImpulso = !impulso(o, m);
    this.probar(mint, m, conImpulso);
    const pl = this.plan();
    if (!pl.jugada || (JUGADAS[pl.jugada].impulso && !conImpulso)) return;
    this.comprar(mint, m, res.JUDGE[1], pl.jugada);
  }

  /** LAB: prueba la moneda aprobada con todas las jugadas, en el mismo horario que el libro y sin tocar el saldo. */
  probar(mint: string, m: Mercado, conImpulso: boolean) {
    const r = this.regimen();
    if (!r || this.cerrado() || ahora() - (m.leido ?? 0) > PRECIO_VIEJO_S) return; // mismas condiciones que el libro
    const n = labAbrir(this.lab, mint, m, this.tamano(r), conImpulso, r, this.S.sol, ahora());
    if (!n) return;
    this.S.ag.LAB.rev += n;
    this.S.ag.LAB.ult = `${m.simbolo}: ${n} prueba(s) abierta(s)`;
  }

  /** LAB: compara precios de las pruebas abiertas. Va aparte: si falla, no afecta al libro. */
  async vigilarLab() {
    const pares = labPares(this.lab), ks = Object.keys(pares);
    if (!ks.length) return;
    const leidos = await this.api.mercados(ks, pares);
    const ms: Record<string, Mercado | null> = {};
    const t0 = ahora();
    let dudas = 5; // consultas de a una para confirmar que una moneda desapareció (y no más de 10 s en total)
    for (const k of ks) {
      if (leidos[k]) ms[k] = leidos[k];
      else if (dudas-- > 0 && ahora() - t0 < 10)
        try {
          ms[k] = await this.api.mercado(k, pares[k]);
        } catch {
          /* error de red: se mira en la próxima vuelta */
        }
    }
    for (const x of labRevisar(this.lab, ms, this.S.sol, ahora())) {
      this.pruebasCerradas.push(x);
      this.S.ag.LAB.ult = `${x.sim}: ${x.jugada} ${x.pct >= 0 ? "+" : ""}${x.pct.toFixed(1)}% neto`;
    }
  }

  /** LAB: corrige el examen de cada jugada con las pruebas cerradas de su versión actual. */
  corregir(ops: OpLab[]) {
    const antes = Object.fromEntries(this.examen.map((v) => [v.jugada, v.aprobada]));
    this.examen = Object.keys(JUGADAS).map((j) => examinar(j, ops));
    this.ultExamen = ahora();
    for (const v of this.examen)
      if (v.aprobada !== Boolean(antes[v.jugada])) this.ev("SISTEMA", "", "ESTRATEGA", `Jugada ${v.jugada} ${v.aprobada ? "APROBADA" : "reprobada"}: ${v.motivo}`);
    const a = this.S.ag.ESTRATEGA, pl = this.plan();
    a.rev++;
    if (!pl.jugada) a.fren++;
    a.ult = pl.jugada ? `Usa ${pl.jugada}` : pl.motivo;
  }

  comprar(mint: string, m: Mercado, riesgo: string, jugada: string) {
    const S = this.S, t = ahora(), usd = this.tamano();
    S.entradas = S.entradas.filter((x) => x > t - 3600);
    const no = escudo({
      mint, m, usd, stop: JUGADAS[jugada].stop, ahora: t, freno: this.freno(), total: this.total(), caja: S.caja,
      abiertas: Object.keys(S.pos), entradasHora: S.entradas.length,
    });
    S.ag.ESCUDO.rev++;
    if (no) {
      S.ag.ESCUDO.fren++;
      S.ag.ESCUDO.ult = `${m.simbolo}: ${no}`;
      this.bloqueos[no] = (this.bloqueos[no] ?? 0) + 1;
      return;
    }
    const { p, com, red, imp } = abrir(mint, m, usd, jugada, riesgo, t);
    S.caja -= usd;
    this.gasto(com, red, imp);
    S.pos[mint] = p;
    S.entradas.push(t);
    if (S.obs[mint]) S.obs[mint].fin = true;
    const r = this.regimen();
    this.ev("COMPRA", p.sim, "STAGER",
      `Jugada ${jugada}, mercado ${r ? NOMBRE_REGIMEN[r] : "sin datos"}. Entrada $${usd.toFixed(2)}; stop ${p.stop}%. ${riesgo}`);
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
    if (p.cerrar) return this.cerrar(mint, "Cierre manual");
    const q = salida(p, JUGADAS[jugadaDe(p)], t);
    if (!q) return;
    if (q.cerrar) return this.cerrar(mint, q.motivo);
    // Jugada paciente: vende la mitad y deja correr el resto
    const [v, ...k] = desgloseVenta(p.tokens / 2, p.precio, p.liq, p.costo_red ?? COSTO_RED);
    this.gasto(k[0], k[1], k[2]);
    p.tokens /= 2;
    p.vendido = 50;
    p.cobrado += v;
    this.S.caja += v;
    this.ev("VENTA", p.sim, "CLOSER", `Vendió 50% con el precio +${q.pct.toFixed(0)}%: cobró $${v.toFixed(2)}`);
    this.guardar();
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
      ganancia: g, pct: (100 * g) / p.usd, motivo, riesgo: p.riesgo, jugada: jugadaDe(p),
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
    if (a === "rearmar" && this.S.apagado) {
      this.S.apagado = "";
      this.S.maximo = this.total(); // el freno total vuelve a medirse desde el saldo de ahora
      this.ev("SISTEMA", "", "ESCUDO", "Compras rearmadas por vos: el freno total se mide desde el saldo actual");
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
    const S = this.S, c = S.cerradas, s = sql(), pl = this.plan();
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
      equipo: {
        examen: this.examen, abiertas: Object.keys(this.lab.pruebas).length, jugada: pl.jugada, motivo: pl.motivo, obligatorio: EXAMEN_OBLIGATORIO,
        apagado: S.apagado ?? "", parte: this.parte,
      },
      ev: ev.map((r) => [r.t, r.tipo, r.sim, r.agente, r.txt] as Evento),
    };
  }

  /** COORDINADOR: el parte del día. Una vez por día, desde PARTE_HORA. Devuelve true si armó uno nuevo. */
  armarParte(): boolean {
    const { dia, hora } = local();
    if (this.parteDia === dia || hora < PARTE_HORA) return false;
    const S = this.S, t = ahora(), desde = this.parte?.t ?? t - 86400;
    const d = (x: number) => `${x < 0 ? "-" : "+"}$${Math.abs(x).toFixed(2)}`;
    const r = this.regimen(), pl = this.plan(), tot = this.total(), P = Object.values(S.pos);
    const C = S.cerradas.filter((x) => x.cerrada > desde), bl = Object.entries(this.bloqueos).sort((a, b) => b[1] - a[1]);
    const decidir = S.apagado ? "¿Rearmo las compras? El Escudo las apagó; el botón está en el panel."
      : S.pausa ? "Las compras están en pausa. ¿Las reanudás desde el panel?" : "Ninguna por hoy.";
    this.parte = {
      t,
      texto: [
        `Mesa de agentes (SIMULADO) · ${dia}`,
        `Mercado: ${r ? `${NOMBRE_REGIMEN[r]} (${this.ctx!.motivo})` : "sin datos"}`,
        `Saldo: $${tot.toFixed(2)} (${d(tot - CAPITAL)} desde el inicio)`,
        `Desde el último parte: ${C.length} cerradas, resultado ${d(C.reduce((s, x) => s + x.ganancia, 0))}`,
        P.length ? `Abiertas: ${P.map((p) => `${p.sim} ${d(p.cobrado + this.valor(p) - p.usd)}`).join(", ")}` : "Abiertas: ninguna",
        `Estratega: ${pl.jugada ? `usa ${pl.jugada}` : `no compra; ${pl.motivo}`}`,
        `Laboratorio: ${Object.keys(this.lab.pruebas).length} pruebas abiertas; ${this.examen.map((v) => `${v.jugada} ${v.n} cerradas (${v.media >= 0 ? "+" : ""}${v.media.toFixed(1)}% c/u)`).join(", ") || "sin cerradas"}`,
        `Escudo frenó: ${bl.length ? bl.slice(0, 3).map(([k, n]) => `${k} (${n})`).join("; ") : "nada"}`,
        this.error ? `Error: ${this.error}` : "",
        `Decisión que necesito de vos: ${decidir}`,
      ].filter(Boolean).join("\n"),
    };
    this.parteDia = dia;
    this.bloqueos = {};
    return true;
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
    const lab = M.vigilarLab().catch(() => {}); // el laboratorio nunca frena al libro
    // El escaneo va cada VUELTA_S; si el cron llega un poco antes de tiempo se espera a la próxima.
    if (ahora() - M.ultScan >= VUELTA_S - 3) hacer.push(M.escanear());
    for (const r of await Promise.allSettled(hacer))
      if (r.status === "rejected") M.error = `Error interno: ${nombre(r.reason)}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`;
    await lab;
    if (ahora() - M.ultExamen > EXAMEN_S) {
      const ops = await sql()<OpLab[]>`select t0, t1, jugada, firma, regimen, mint, sim, usd, pct, sol0, sol1, motivo from lab
        where firma in ${sql()(Object.keys(JUGADAS).map(firma))} order by t1 desc limit 6000`;
      M.corregir([...ops]);
    }
    // Segunda pasada de la guardia si el escaneo tardó: las posiciones abiertas no quedan 20 s sin mirar.
    if (Object.keys(M.S.pos).length && ahora() - M.ultGuardia >= 5) await M.vigilar().catch(() => {});
    await M.aplicarAcciones(); // lo que se pidió desde el panel mientras corría la vuelta
    M.freno(); // aunque no haya compras, el día nuevo y el apagado por caída se registran en cada vuelta
    const parte = M.armarParte();
    await M.persistir();
    // Se manda después de guardar: si algo falla se pierde un mensaje, pero nunca se repite cada 20 s
    const falla = parte ? await mandarTelegram(M.parte!.texto) : "";
    if (falla) console.warn("Parte del día:", falla);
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
