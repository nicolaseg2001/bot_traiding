// Cuenta real de fomo, SOLO LECTURA, a través de fomoapi.io (un servicio aparte que lee los datos públicos de fomo).
// No usa la contraseña ni la billetera de fomo y no puede comprar ni vender: únicamente trae tenencias y operaciones.
// Lo leído se guarda en kv 'fomo' para que el panel lo muestre sin gastar créditos en cada recarga.
import "server-only";
import { FOMO_MANUAL_MIN, FOMO_POSICIONES_MIN, FOMO_REINTENTO_CORTO_MIN, FOMO_REINTENTO_MIN, FOMO_TENENCIAS_MIN } from "./config";
import { esquema, sql } from "./db";
import type { CuentaFomo, PosicionFomo, TenenciaFomo, VistaFomo } from "./tipos";

const BASE = "https://api.fomoapi.io";
const ahora = () => Date.now() / 1000;
const claveApi = () => (process.env.FOMOAPI_KEY || "").trim();
/** Usuario de fomo sin la @. Solo letras, números, punto, guion y guion bajo: va dentro de la dirección de la consulta. */
const usuario = () => {
  const u = (process.env.FOMO_USUARIO || "").trim().replace(/^@/, "");
  return /^[A-Za-z0-9_.-]{1,40}$/.test(u) ? u : "";
};

function faltantes(): string[] {
  const f: string[] = [];
  if (!claveApi()) f.push("FOMOAPI_KEY");
  if (!usuario()) f.push("FOMO_USUARIO");
  return f;
}

const vacia = (u: string): CuentaFomo => ({
  usuario: u, tenencias: [], total: null, porRed: {}, completo: null, posiciones: [],
  tT: 0, tP: 0, intento: 0, error: "", creditos: null,
});

// Lectores tolerantes: si fomoapi cambia un campo, se muestra "—" en vez de romper el panel.
type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {});
const num = (x: unknown): number | null => {
  const n = typeof x === "string" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const txt = (x: unknown, max = 80) => (typeof x === "string" ? x.slice(0, max) : "");
const fecha = (x: unknown): number | null => {
  const t = typeof x === "string" ? Date.parse(x) : NaN;
  return Number.isFinite(t) ? t / 1000 : null;
};
const lista = (j: Obj, ...k: string[]): unknown[] => {
  for (const c of k) if (Array.isArray(j[c])) return j[c] as unknown[];
  return [];
};

function leerTenencias(j: Obj): Pick<CuentaFomo, "tenencias" | "total" | "porRed" | "completo"> {
  const tenencias: TenenciaFomo[] = lista(j, "holdings", "balances").slice(0, 200).map((x) => {
    const h = obj(x), tk = obj(h.token);
    return {
      sim: txt(tk.symbol || h.symbol, 20) || "?", dir: txt(tk.address || h.address, 100),
      red: txt(h.chain, 20) || String(tk.networkId ?? ""), cant: num(h.amount), precio: num(h.priceUsd),
      valor: num(h.valueUsd), var24: num(h.change24h),
    };
  });
  tenencias.sort((a, b) => (b.valor ?? 0) - (a.valor ?? 0));
  const porRed: Record<string, number> = {};
  for (const [red, v] of Object.entries(obj(j.byChain))) {
    const val = num(obj(v).valueUsd);
    if (val != null) porRed[red.slice(0, 20)] = val;
  }
  return { tenencias, total: num(j.totalValueUsd), porRed, completo: typeof j.complete === "boolean" ? j.complete : null };
}

function leerPosiciones(j: Obj): PosicionFomo[] {
  return lista(j, "positions", "trades", "data").slice(0, 200).map((x, i) => {
    const p = obj(x), tk = obj(p.token);
    return {
      id: txt(p.tradeId, 100) || String(i), sim: txt(tk.symbol || p.symbol, 20) || "?", dir: txt(tk.address, 100),
      abierta: p.status === "open", cant: num(p.amount), entrada: num(p.avgEntryPrice), salida: num(p.avgExitPrice),
      precio: num(p.priceUsd), costo: num(p.costBasisUsd), realizada: num(p.realizedPnlUsd),
      noRealizada: num(p.unrealizedPnlUsd), desde: fecha(p.createdAt), hasta: fecha(p.closedAt),
    };
  });
}

const MOTIVOS: Record<number, string> = {
  401: "fomoapi no acepta la clave (FOMOAPI_KEY). Revisala en fomoapi.io/dashboard",
  402: "Se terminaron los créditos del mes de fomoapi. Vuelven el mes que viene",
  404: "fomo no encuentra ese usuario (FOMO_USUARIO)",
  429: "fomoapi pidió esperar un poco antes de volver a consultar",
  503: "fomo no respondió a tiempo (pasa con cuentas nuevas o sin operaciones). Se reintenta solo en unos minutos",
};

/** Error de fomoapi. `corto` = corte momentáneo de fomo (503), que no cobra créditos y conviene reintentar pronto. */
class ErrorFomo extends Error {
  constructor(msg: string, readonly corto: boolean) {
    super(msg);
  }
}

async function consultar(ruta: string): Promise<{ j: Obj; creditos: number | null }> {
  const r = await fetch(BASE + ruta, {
    headers: { authorization: `Bearer ${claveApi()}`, accept: "application/json" },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  const creditos = num(r.headers.get("x-credits-remaining"));
  if (!r.ok) throw new ErrorFomo(MOTIVOS[r.status] ?? `fomoapi respondió ${r.status}`, r.status === 503);
  return { j: obj(await r.json()), creditos };
}

async function leerGuardada(): Promise<CuentaFomo | null> {
  const r = await sql()<{ v: CuentaFomo }[]>`select v from kv where k = 'fomo'`;
  return r[0]?.v ?? null;
}

/** Lo que muestra el panel. No consulta a fomoapi: solo lee lo guardado. */
export async function vistaFomo(): Promise<VistaFomo> {
  const falta = faltantes();
  if (falta.length) return { configurado: false, falta };
  const u = usuario(), g = await leerGuardada();
  return { configurado: true, manualMin: FOMO_MANUAL_MIN, ...(g && g.usuario === u ? g : vacia(u)) };
}

/** Trae de fomoapi lo que esté vencido y lo guarda. La llama cada vuelta del cron (barato: casi siempre no hay nada que hacer)
 *  y el botón del panel con `manual`, que fuerza las dos lecturas si pasaron FOMO_MANUAL_MIN minutos desde la última. */
export async function actualizarFomo(manual = false): Promise<{ ok: boolean; motivo: string }> {
  if (faltantes().length) return { ok: false, motivo: "Falta configurar " + faltantes().join(" y ") };
  await esquema();
  const u = usuario(), t = ahora();
  const prev = await leerGuardada();
  const g = prev && prev.usuario === u ? prev : vacia(u);

  let tenencias = t - g.tT >= FOMO_TENENCIAS_MIN * 60;
  let posiciones = t - g.tP >= FOMO_POSICIONES_MIN * 60;
  if (manual) {
    const espera = FOMO_MANUAL_MIN * 60 - (t - g.intento);
    if (espera > 0) return { ok: false, motivo: `Esperá ${Math.ceil(espera / 60)} min para volver a actualizar (cuida los créditos gratis)` };
    tenencias = posiciones = true;
  } else if (g.error && t - g.intento < (g.corto ? FOMO_REINTENTO_CORTO_MIN : FOMO_REINTENTO_MIN) * 60) {
    return { ok: true, motivo: "esperando para reintentar" };
  }
  if (!tenencias && !posiciones) return { ok: true, motivo: "al día" };

  // Reserva la lectura: si dos vueltas llegan juntas, solo una consulta (y gasta créditos).
  const s = sql();
  await s`insert into kv (k, v) values ('fomo', ${s.json(g as never)}) on conflict (k) do nothing`;
  const tomada = await s`
    update kv set v = v || jsonb_build_object('intento', ${t}::float8)
    where k = 'fomo' and coalesce((v->>'intento')::float8, 0) < ${t - 60}
    returning k`;
  if (!tomada.length) return { ok: false, motivo: "ya se está actualizando" };

  const nueva: CuentaFomo = { ...g, intento: t, error: "" };
  const ruta = `/v2/users/${encodeURIComponent(u)}`;
  const [rt, rp] = await Promise.allSettled([
    tenencias ? consultar(ruta + "/balances") : Promise.resolve(null),
    posiciones ? consultar(ruta + "/positions") : Promise.resolve(null),
  ]);
  const errores: string[] = [];
  let corto = true;
  const fallo = (e: unknown) => {
    errores.push(e instanceof Error ? e.message : String(e));
    if (!(e instanceof ErrorFomo && e.corto)) corto = false;
  };
  if (rt.status === "fulfilled" && rt.value) {
    Object.assign(nueva, leerTenencias(rt.value.j), { tT: t });
    nueva.creditos = rt.value.creditos ?? nueva.creditos;
  } else if (rt.status === "rejected") fallo(rt.reason);
  if (rp.status === "fulfilled" && rp.value) {
    nueva.posiciones = leerPosiciones(rp.value.j);
    nueva.tP = t;
    nueva.creditos = rp.value.creditos ?? nueva.creditos;
  } else if (rp.status === "rejected") fallo(rp.reason);
  nueva.error = [...new Set(errores)].join(" · ");
  nueva.corto = errores.length > 0 && corto;

  await s`update kv set v = ${s.json(nueva as never)} where k = 'fomo'`;
  return { ok: !errores.length, motivo: nueva.error || "actualizada" };
}
