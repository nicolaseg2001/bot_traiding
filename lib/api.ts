// ---------------- DATOS PÚBLICOS ----------------
import "server-only";
import { DE_GECKO, LIQ_MIN, REDES, clave, partes } from "./config";
import { regimen } from "./regimen";
import type { Cadena, Contexto, Link, Mercado } from "./tipos";

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

const ahora = () => Date.now() / 1000;
const num = (x: unknown) => Number(x) || 0;

export class HTTPError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`);
    this.name = "HTTPError";
  }
}

export class Api {
  async get(url: string): Promise<J> {
    const r = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 simulador", Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (!r.ok) throw new HTTPError(r.status);
    return r.json();
  }

  // Las listas de "boosts" traen pares con más liquidez que los perfiles nuevos (casi siempre en $0).
  static LISTAS = ["token-boosts/latest/v1", "token-boosts/top/v1", "token-profiles/latest/v1"];
  // Pools recién creados en GeckoTerminal: solo entran los que ya tienen la liquidez mínima (Regla 1)
  static GECKO = (pg: number) => `https://api.geckoterminal.com/api/v2/networks/solana/new_pools?page=${pg}`;
  static TENDENCIA = "https://api.geckoterminal.com/api/v2/networks/trending_pools?page=1"; // todas las redes
  static GECKO_PAGINAS = 2; // 2 consultas por escaneo: debajo del límite público de 30 por minuto
  static NO_SON_MONEDAS = new Set([
    "So11111111111111111111111111111111111111112", // SOL envuelto
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYb", // USDT
  ]);

  async gecko(): Promise<Record<string, Link[]>> {
    const vistas: Record<string, Link[]> = {};
    const urls = [...Array.from({ length: Api.GECKO_PAGINAS }, (_, i) => Api.GECKO(i + 1)), Api.TENDENCIA];
    for (const u of urls) {
      for (const p of (await this.get(u)).data ?? []) {
        const liq = num(p?.attributes?.reserve_in_usd);
        const base: string = p?.relationships?.base_token?.data?.id ?? "";
        const i = base.lastIndexOf("_");
        const red = DE_GECKO[i >= 0 ? base.slice(0, i) : ""];
        const dir = base.slice(i + 1);
        if (liq >= LIQ_MIN && red && dir && !Api.NO_SON_MONEDAS.has(dir)) vistas[clave(red, dir)] = [];
      }
    }
    return vistas;
  }

  async nuevas(): Promise<[string, Link[]][]> {
    const vistas: Record<string, Link[]> = {};
    let falla: unknown = null;
    try {
      Object.assign(vistas, await this.gecko());
    } catch (e) {
      falla = e;
    }
    for (const lista of Api.LISTAS) {
      let datos: J;
      try {
        datos = await this.get(`https://api.dexscreener.com/${lista}`);
      } catch (e) {
        falla = e;
        continue;
      }
      for (const t of Array.isArray(datos) ? datos : []) {
        const dir = t?.tokenAddress, red = t?.chainId;
        if (red in REDES && dir) {
          const k = clave(red, dir);
          vistas[k] = vistas[k]?.length ? vistas[k] : t.links ?? [];
        }
      }
    }
    if (!Object.keys(vistas).length && falla) throw falla; // solo es error si fallaron todas las listas
    return Object.entries(vistas);
  }

  async mercado(k: string, par?: string | null) {
    const [red, dir] = partes(k);
    return leerMercado(await this.get(`https://api.dexscreener.com/latest/dex/tokens/${dir}`), dir, par, red);
  }

  /** Hasta 30 monedas por consulta en vez de una por una. */
  async mercados(mints: string[], pares: Record<string, string> = {}) {
    const out: Record<string, Mercado | null> = {};
    const porRed: Record<string, string[]> = {};
    for (const k of mints) (porRed[partes(k)[0]] ??= []).push(k);
    for (const [red, ks] of Object.entries(porRed)) {
      for (let i = 0; i < ks.length; i += 30) {
        const grupo = ks.slice(i, i + 30);
        const ps = await this.get(`https://api.dexscreener.com/tokens/v1/${red}/` + grupo.map((k) => partes(k)[1]).join(","));
        if (!Array.isArray(ps)) throw new Error("respuesta inesperada");
        for (const k of grupo) out[k] = leerMercado({ pairs: ps }, partes(k)[1], pares[k], red);
      }
    }
    return out;
  }

  /** Estado general: variación de SOL en 24 h (CoinGecko), índice de miedo (alternative.me) y régimen (velas diarias de Coinbase). */
  async general(): Promise<Contexto> {
    const [g, f, v] = await Promise.all([
      this.get("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true"),
      this.get("https://api.alternative.me/fng/?limit=1"),
      this.get("https://api.exchange.coinbase.com/products/SOL-USD/candles?granularity=86400"),
    ]);
    const sol = Number(g.solana.usd_24h_change), miedo = parseInt(f.data[0].value, 10);
    if (!Number.isFinite(sol) || !Number.isFinite(miedo)) throw new Error("respuesta inesperada");
    const velas = (v as number[][]).slice(0, 20).reverse(); // vienen de la más nueva a la más vieja; la primera es la de hoy, sin cerrar
    if (ahora() - velas.at(-1)![0] > 2 * 86400) throw new Error("velas de SOL viejas");
    const { r, motivo } = regimen(velas.map((x) => num(x[4])), sol, miedo);
    return { sol24: Math.round(sol * 10) / 10, miedo, t: ahora(), regimen: r, motivo };
  }

  /** Máximo histórico del par en dólares (velas diarias de GeckoTerminal, incluye el día de hoy). */
  async ath(par: string, red = "solana"): Promise<number | null> {
    const l: J[] = (await this.get(`https://api.geckoterminal.com/api/v2/networks/${REDES[red][0]}/pools/${par}/ohlcv/day?limit=1000`)).data.attributes.ohlcv_list;
    return l?.length ? Math.max(...l.map((x) => num(x[2]))) : null;
  }

  async cadena(k: string, par: string): Promise<Cadena> {
    const [red, dir] = partes(k);
    if (red === "solana") return leerCadena(await this.get(`https://api.rugcheck.xyz/v1/tokens/${dir}/report`), par);
    const d = await this.get(`https://api.gopluslabs.io/api/v1/token_security/${REDES[red][1]}?contract_addresses=${dir}`);
    const res = Object.fromEntries(Object.entries(d?.result ?? {}).map(([a, v]) => [a.toLowerCase(), v]));
    const r = res[dir.toLowerCase()];
    if (!r) throw new Error("GoPlus todavía no tiene el informe");
    return leerGoplus(r, par);
  }
}

/** null = la fuente respondió bien y la moneda no tiene mercado. Un error de red lanza excepción: no es lo mismo. */
export function leerMercado(d: J, mint: string, par?: string | null, red = "solana"): Mercado | null {
  if (!d || typeof d !== "object" || !("pairs" in d)) throw new Error("respuesta inesperada");
  const igual = red === "solana" ? (a: unknown) => a === mint : (a: unknown) => String(a).toLowerCase() === mint.toLowerCase();
  const ps: J[] = (d.pairs ?? []).filter((p: J) => p?.chainId === red && p.priceUsd && igual(p.baseToken?.address));
  if (!ps.length) return null;
  const L = (p: J): number => p.liquidity?.usd || 0;
  const p = ps.find((x) => x.pairAddress === par) ?? ps.reduce((a, b) => (L(b) > L(a) ? b : a));
  const h1 = p.txns?.h1 ?? {};
  const ch = p.priceChange ?? {};
  let sol: number | null = null;
  if (p.quoteToken?.symbol === "SOL" && num(p.priceNative) > 0) sol = num(p.priceUsd) / num(p.priceNative);
  const nac = p.pairCreatedAt;
  return {
    simbolo: p.baseToken.symbol || mint.slice(0, 6), nombre: p.baseToken.name || "", par: p.pairAddress, url: p.url || "",
    dex: p.dexId, precio: num(p.priceUsd), liq: L(p), fdv: p.fdv || 0, vol: p.volume?.h1 || 0,
    compras: h1.buys || 0, ventas: h1.sells || 0, c5: ch.m5 || 0, c1h: ch.h1 || 0, c24: ch.h24 || 0,
    edad: nac ? Math.round((Date.now() - nac) / 60000) : null, sol: red === "solana" ? sol : null, red, leido: ahora(),
  };
}

export function leerCadena(d: J, par: string): Cadena {
  const tok = d.token ?? {}, conocidas: Record<string, J> = d.knownAccounts ?? {};
  const sup = tok.supply || 0;
  const noPersona = new Set(Object.entries(conocidas).filter(([, v]) => ["AMM", "LOCKER"].includes(v?.type)).map(([k]) => k));
  const hold: J[] = (d.topHolders ?? []).filter((h: J) => !noPersona.has(h.owner) && !noPersona.has(h.address));
  const m = (d.markets ?? []).find((x: J) => x.pubkey === par);
  const ext = d.token_extensions ?? {};
  const redes = (d.insiderNetworks ?? []).reduce((s: number, n: J) => s + (n.currentHolding || 0), 0);
  const ins = hold.filter((h) => h.insider).reduce((s, h) => s + (h.pct || 0), 0);
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return {
    riesgo: d.score_normalised ?? null,
    peligros: (d.risks ?? []).filter((x: J) => x.level === "danger").map((x: J) => x.name),
    emitir: Boolean(d.mintAuthority || tok.mintAuthority), congelar: Boolean(d.freezeAuthority || tok.freezeAuthority),
    lp: m?.lp?.lpLockedPct ?? null, top10: r1(hold.slice(0, 10).reduce((s, h) => s + (h.pct || 0), 0)),
    dev: sup ? Math.round((10000 * (d.creatorBalance || 0)) / sup) / 100 : null,
    insiders: r1(Math.max(ins, sup ? (100 * redes) / sup : 0)), rug: Boolean(d.rugged),
    impuesto: d.transferFee?.pct || 0,
    trampa: Boolean(ext.permanentDelegate || ext.transferHook || ext.nonTransferable),
    holders: d.totalHolders ?? null,
  };
}

const MUERTAS = new Set(["0x0000000000000000000000000000000000000000", "0x000000000000000000000000000000000000dead"]);

/** Informe de GoPlus (redes tipo Ethereum) llevado a la misma forma que el de RugCheck. Los % de GoPlus vienen de 0 a 1. */
export function leerGoplus(r: J, par: string): Cadena {
  const f = (x: string) => num(r[x]);
  const si = (...xs: string[]) => xs.some((x) => String(r[x]) === "1");
  const low = (x: unknown) => String(x ?? "").toLowerCase();
  const pozos = new Set<string>([...(r.dex ?? []).map((x: J) => low(x.pair)), ...(r.dex ?? []).map((x: J) => low(x.pool_manager)), low(par)]);
  const hold: J[] = (r.holders ?? []).filter((h: J) => !pozos.has(low(h.address)) && !MUERTAS.has(low(h.address)) && String(h.is_locked) !== "1");
  const lps: J[] = r.lp_holders ?? [];
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const lp = lps.length
    ? r1(100 * lps.filter((h) => String(h.is_locked) === "1" || MUERTAS.has(low(h.address))).reduce((s, h) => s + num(h.percent), 0))
    : null;
  const peligros = ([
    ["is_honeypot", "no se puede vender (honeypot)"], ["cannot_sell_all", "no deja vender todo"],
    ["cannot_buy", "no deja comprar"], ["honeypot_with_same_creator", "el creador ya hizo otra estafa"],
  ] as const).filter(([x]) => si(x)).map(([, n]) => n);
  return {
    riesgo: null, peligros, emitir: si("is_mintable"), congelar: si("is_blacklisted", "transfer_pausable"),
    lp, top10: r1(100 * hold.slice(0, 10).reduce((s, h) => s + num(h.percent), 0)),
    dev: Math.round(10000 * Math.max(f("creator_percent"), f("owner_percent"))) / 100, insiders: 0, rug: peligros.length > 0,
    impuesto: r1(100 * Math.max(f("buy_tax"), f("sell_tax"), f("transfer_tax"))),
    trampa: si("hidden_owner", "can_take_back_ownership", "selfdestruct", "owner_change_balance", "slippage_modifiable",
      "personal_slippage_modifiable", "trading_cooldown", "is_proxy") || String(r.is_open_source) === "0",
    holders: parseInt(r.holder_count, 10) || 0,
  };
}
