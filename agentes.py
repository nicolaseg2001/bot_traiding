#!/usr/bin/env python3
"""Mesa de 6 agentes para memecoins de Solana. SOLO SIMULADO: no pide claves, no usa billetera, no envia ordenes.
Necesita Python 3.9 o mas nuevo. No hay que instalar nada mas.   Uso: python agentes.py"""
import csv, io, json, os, sqlite3, sys, threading, time, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

AQUI = os.path.dirname(os.path.abspath(__file__))
PUERTO = 8777

# ---------------- AJUSTES (todos los limites estan aca) ----------------
CAPITAL = 100.0           # dolares virtuales iniciales
POSICION_PCT = 0.02       # 2% del libro actual: en memecoins se supone que cada compra se puede perder entera
MAX_ABIERTAS = 5          # posiciones al mismo tiempo (regla tuya)
MAX_ENTRADAS_HORA = 6     # entradas nuevas por hora
SLIPPAGE_MAX = 0.03       # deslizamiento máximo permitido
ESCANEO_S, GUARDIA_S = 20, 5   # segundos entre escaneos de monedas nuevas / entre controles de posiciones abiertas
ESPERA_MAX = 20           # minutos que una moneda puede quedar en espera antes de descartarla y dejar lugar a otras
MAX_RADAR = 120           # monedas vigiladas a la vez
COMISION = 0.01           # 1% por compra y 1% por venta (supuesto: pozo + deslizamiento)
COSTO_RED = 0.02          # dolares fijos por cada orden (supuesto)
FRENO_DIA = 0.10          # si cae esto, no compra mas hasta 00:00 UTC
EDAD_MIN, EDAD_MAX = 0, 6 * 60          # minutos: con mas de 6 h solo entra si esta en maximo historico
ATH_MARGEN = 3            # % debajo del maximo historico que todavia cuenta como "en maximo"
ATH_POR_ESCANEO = 4       # consultas de historial por escaneo (limite publico de GeckoTerminal: 30 por minuto)
HORARIO_CERRADO = (1, 8)  # sin compras entre la 1:00 y las 8:00, hora local de esta computadora
LIQ_MIN = 20_000
TOP10_MAX, DEV_MAX = 25, 5   # % maximo de los 10 mayores (sin pozo ni curva) y del creador
LIQ_CAIDA = 40            # si la liquidez cae este % desde la compra, vende todo (señal de retiro de liquidez)
STOP, TOMA_1, TOMA_2, TRAIL = -35, 100, None, 35   # stop %; vende 50% en TOMA_1 (recupera lo invertido); el resto corre sin techo hasta caer TRAIL% desde el maximo (TOMA_2 None = sin segunda venta)
LP_MIN = 90               # % minimo de liquidez bloqueada o quemada
INSIDERS_MAX = 20         # % maximo en billeteras vinculadas entre si
VOL_MAX = 3               # Regla 7: volumen de 1 h mayor a 3 veces la liquidez = compras y ventas falsas
SUBA_1H_MAX = 100         # Regla 7: ya subio mas de 100% en 1 h = se llega tarde
FRENO_SOL_24H = -5        # freno de mercado: no compra si SOL cayo mas de 5% en 24 h
FRENO_MIEDO = 20          # freno de mercado: no compra si el indice de miedo y codicia esta debajo de 20
MERCADO_S = 600           # cada cuantos segundos se consulta el estado general del mercado

AGENTES = {
    "FINDER": "Escanea pares nuevos y aplica las reglas 1, 2 y 7",
    "AUDITOR": "Revisa contrato y tenedores y aplica las reglas 3 y 4",
    "JUDGE": "Puntua sobrevivientes y exige 80 o mas",
    "STAGER": f"Calcula el {POSICION_PCT:.0%} del libro y fija el stop antes de entrar",
    "CLOSER": "Vigila salidas, stops y transferencia del creador",
}

# ---------------- DATOS PUBLICOS ----------------
class API:
    def get(self, url):
        r = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 simulador", "Accept": "application/json"})
        with urllib.request.urlopen(r, timeout=15) as f:
            return json.load(f)

    # Las listas de "boosts" traen pares con mas liquidez que los perfiles nuevos (casi siempre en $0).
    LISTAS = ("token-boosts/latest/v1", "token-boosts/top/v1", "token-profiles/latest/v1")

    # Pools recien creados en GeckoTerminal: solo entran los que ya tienen la liquidez minima (Regla 1)
    GECKO = "https://api.geckoterminal.com/api/v2/networks/solana/new_pools?page={}"
    GECKO_PAGINAS = 2         # 2 consultas por escaneo (cada 20 s = 6 por minuto): debajo del limite publico de 30 por minuto
    NO_SON_MONEDAS = {"So11111111111111111111111111111111111111112",   # SOL envuelto
                      "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",  # USDC
                      "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYb"}  # USDT

    def gecko(self):
        vistas = {}
        for pg in range(1, self.GECKO_PAGINAS + 1):
            for p in self.get(self.GECKO.format(pg)).get("data") or []:
                liq = float((p.get("attributes") or {}).get("reserve_in_usd") or 0)
                base = (((p.get("relationships") or {}).get("base_token") or {}).get("data") or {}).get("id", "")
                mint = base.split("_", 1)[-1]
                if liq >= LIQ_MIN and base.startswith("solana_") and mint not in self.NO_SON_MONEDAS:
                    vistas[mint] = []
        return vistas

    def nuevas(self):
        vistas, falla = {}, None
        try:
            vistas.update(self.gecko())
        except Exception as e:
            falla = e
        for lista in self.LISTAS:
            try:
                datos = self.get(f"https://api.dexscreener.com/{lista}")
            except Exception as e:
                falla = e; continue
            for t in datos if isinstance(datos, list) else []:
                mint = t.get("tokenAddress")
                if t.get("chainId") == "solana" and mint:
                    links = vistas.get(mint) or t.get("links") or []
                    vistas[mint] = links
        if not vistas and falla: raise falla   # solo es error si fallaron todas las listas
        return list(vistas.items())

    def mercado(self, mint, par=None):
        return leer_mercado(self.get(f"https://api.dexscreener.com/latest/dex/tokens/{mint}"), mint, par)

    def mercados(self, mints, pares=None):
        """Hasta 30 monedas por consulta en vez de una por una: el escaneo pasa de ~1 minuto a pocos segundos."""
        pares, out = pares or {}, {}
        for i in range(0, len(mints), 30):
            grupo = mints[i:i + 30]
            ps = self.get("https://api.dexscreener.com/tokens/v1/solana/" + ",".join(grupo))
            if not isinstance(ps, list): raise ValueError("respuesta inesperada")
            for mint in grupo:
                out[mint] = leer_mercado({"pairs": ps}, mint, pares.get(mint))
        return out

    def general(self):
        """Estado general: variacion de SOL en 24 h (CoinGecko) e indice de miedo y codicia (alternative.me)."""
        sol = self.get("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true")["solana"]["usd_24h_change"]
        miedo = int(self.get("https://api.alternative.me/fng/?limit=1")["data"][0]["value"])
        return dict(sol24=round(sol, 1), miedo=miedo, t=time.time())

    def ath(self, par):
        """Maximo historico del par en dolares (velas diarias de GeckoTerminal, incluye el dia de hoy)."""
        l = self.get(f"https://api.geckoterminal.com/api/v2/networks/solana/pools/{par}/ohlcv/day?limit=1000")["data"]["attributes"]["ohlcv_list"]
        return max(float(x[2]) for x in l) if l else None

    def cadena(self, mint, par):
        return leer_cadena(self.get(f"https://api.rugcheck.xyz/v1/tokens/{mint}/report"), par)


def leer_mercado(d, mint, par=None):
    """None = la fuente respondio bien y la moneda no tiene mercado. Un error de red lanza excepcion: no es lo mismo."""
    if not isinstance(d, dict) or "pairs" not in d:
        raise ValueError("respuesta inesperada")
    ps = [p for p in d["pairs"] or [] if p.get("chainId") == "solana" and p.get("priceUsd")
          and (p.get("baseToken") or {}).get("address") == mint]
    if not ps:
        return None
    L = lambda p: (p.get("liquidity") or {}).get("usd") or 0
    p = next((x for x in ps if x.get("pairAddress") == par), None) or max(ps, key=L)
    h1 = (p.get("txns") or {}).get("h1") or {}
    ch = p.get("priceChange") or {}
    sol = None
    if (p.get("quoteToken") or {}).get("symbol") == "SOL" and float(p.get("priceNative") or 0) > 0:
        sol = float(p["priceUsd"]) / float(p["priceNative"])
    nac = p.get("pairCreatedAt")
    return dict(simbolo=p["baseToken"].get("symbol") or mint[:6], nombre=p["baseToken"].get("name") or "",
                par=p.get("pairAddress"), url=p.get("url") or "", dex=p.get("dexId"), precio=float(p["priceUsd"]), liq=L(p),
                fdv=p.get("fdv") or 0, vol=(p.get("volume") or {}).get("h1") or 0, compras=h1.get("buys") or 0,
                ventas=h1.get("sells") or 0, c5=ch.get("m5") or 0, c1h=ch.get("h1") or 0,
                edad=round((time.time() * 1000 - nac) / 60000) if nac else None, sol=sol)


def leer_cadena(d, par):
    tok, conocidas = d.get("token") or {}, d.get("knownAccounts") or {}
    sup = tok.get("supply") or 0
    no_persona = {k for k, v in conocidas.items() if v.get("type") in ("AMM", "LOCKER")}
    hold = [h for h in d.get("topHolders") or [] if h.get("owner") not in no_persona and h.get("address") not in no_persona]
    mk = d.get("markets") or []
    m = next((x for x in mk if x.get("pubkey") == par), None)
    ext = d.get("token_extensions") or {}
    redes = sum(n.get("currentHolding") or 0 for n in d.get("insiderNetworks") or [])
    ins = sum(h.get("pct") or 0 for h in hold if h.get("insider"))
    return dict(riesgo=d.get("score_normalised"), peligros=[x.get("name") for x in d.get("risks") or [] if x.get("level") == "danger"],
                emitir=bool(d.get("mintAuthority") or tok.get("mintAuthority")), congelar=bool(d.get("freezeAuthority") or tok.get("freezeAuthority")),
                lp=((m or {}).get("lp") or {}).get("lpLockedPct"), top10=round(sum(h.get("pct") or 0 for h in hold[:10]), 1),
                dev=round(100 * (d.get("creatorBalance") or 0) / sup, 2) if sup else None,
                insiders=round(max(ins, 100 * redes / sup if sup else 0), 1), rug=bool(d.get("rugged")),
                impuesto=(d.get("transferFee") or {}).get("pct") or 0,
                trampa=bool(ext.get("permanentDelegate") or ext.get("transferHook") or ext.get("nonTransferable")),
                holders=d.get("totalHolders"))

# ---------------- AGENTES: devuelven (estado, motivo). ok / espera (se revisa despues) / veto (definitivo) ----------------
OK = ("ok", "Sin problemas")

def francotirador(o, m, c):
    if m["edad"] is None: return "espera", "No se conoce la edad"
    if m["edad"] > EDAD_MAX:   # Regla 2: con mas de 6 h solo vale si esta haciendo un nuevo maximo historico
        if m.get("ath") is None: return "espera", f"Regla 2: tiene {ed_txt(m['edad'])}; falta verificar si está en máximo histórico"
        abajo = 100 * (1 - m["precio"] / m["ath"]) if m["ath"] else 100
        if abajo > ATH_MARGEN: return "espera", f"Regla 2: tiene {ed_txt(m['edad'])} y está {abajo:.0f}% debajo de su máximo histórico"
    # Con menos de 6 h todavía puede juntar liquidez: se espera y se revisa en cada escaneo (la Regla 2 la veta al pasar las 6 h)
    if m["liq"] < LIQ_MIN: return "espera", f"Regla 1: liquidez ${m['liq']:,.0f}, mínimo $20,000; se revisa hasta las 6 h"
    # Regla 7: mercados que no son reales o a los que se llega tarde
    if m["compras"] + m["ventas"] == 0: return "veto", "Regla 7: nadie compró ni vendió en la última hora; el precio no es real"
    if m["fdv"] and m["liq"] > m["fdv"]: return "veto", f"Regla 7: la liquidez (${m['liq']:,.0f}) supera el valor total (${m['fdv']:,.0f}); datos que no cuadran"
    if m["vol"] > VOL_MAX * m["liq"]: return "veto", f"Regla 7: volumen de 1 h ${m['vol']:,.0f}, más de {VOL_MAX} veces la liquidez; posible volumen falso"
    if m["c1h"] > SUBA_1H_MAX: return "veto", f"Regla 7: ya subió {m['c1h']:.0f}% en 1 h; se llega tarde"
    return OK

def ed_txt(mins): return f"{mins // 60} h" if mins < 2880 else f"{mins // 1440} días"

def liquidez(o, m, c):
    if m["liq"] < LIQ_MIN: return "veto", f"Regla 1: liquidez ${m['liq']:,.0f}, mínimo $20,000"
    if m["edad"] is not None and m["edad"] > EDAD_MAX: return "veto", f"Regla 2: tiene {m['edad']} min"
    return OK

def estafa(o, m, c):
    if c["top10"] > TOP10_MAX: return "veto", f"Regla 3: los 10 mayores tienen {c['top10']}%"
    if c["dev"] is not None and c["dev"] > DEV_MAX: return "veto", f"Regla 4: el creador tiene {c['dev']}%"
    if c["emitir"]: return "veto", "Regla 4: autoridad de emisión no renunciada"
    # Regla 5: anti-estafa con los datos de RugCheck
    if c["rug"]: return "veto", "Regla 5: RugCheck la marca como estafa"
    if c["congelar"]: return "veto", "Regla 5: el creador puede congelar las monedas"
    if c["trampa"]: return "veto", "Regla 5: el contrato puede bloquear o quitar monedas al transferir"
    if c["impuesto"]: return "veto", f"Regla 5: cobra {c['impuesto']}% de impuesto al transferir"
    if c["insiders"] > INSIDERS_MAX: return "veto", f"Regla 5: billeteras vinculadas tienen {c['insiders']}%, máximo {INSIDERS_MAX}%"
    # Regla 6: liquidez bloqueada, para que el creador no pueda retirarla
    if c["lp"] is None: return "espera", "Regla 6: RugCheck todavía no informa la liquidez bloqueada de este par"
    if c["lp"] < LP_MIN: return "veto", f"Regla 6: solo {c['lp']:.0f}% de la liquidez está bloqueada, mínimo {LP_MIN}%"
    return OK

def narrativa(o, m, c):
    propias = [l for l in o["links"] if l.get("type") in ("twitter", "telegram", "discord")
               and not any(x in str(l.get("url")) for x in ("/status/", "/search", "/i/"))]
    if not propias: return "espera", "Sin red propia verificada"
    return OK

def juez(o, m, c):
    if c["top10"] > TOP10_MAX or c["emitir"] or (c["dev"] is not None and c["dev"] > DEV_MAX):
        return "veto", "El Auditor ya mató la operación"
    score = max(0, min(100, 100 - round(c["top10"] * 0.5) - round((c["dev"] or 0) * 2)
                        - round(max(0, -m["c5"]) * 0.5)))
    if score < 80: return "espera", f"Puntaje {score}: mínimo 80"
    return "ok", f"Puntaje {score}: liquidez verificable, tenencia concentrada dentro del límite"

FUN = dict(FINDER=francotirador, AUDITOR=estafa, JUDGE=juez)

def desglose_venta(tokens, precio, liq):
    """(cobrado, comision, red, deslizamiento) de vender: cuanto menos liquidez queda, peor el precio. Sin liquidez se cobra 0."""
    g, r = tokens * precio, liq / 2
    if r <= 0 or g <= 0: return 0.0, 0.0, 0.0, max(0.0, g)
    b = g * r / (r + g); com = b * COMISION
    return max(0.0, b - com - COSTO_RED), com, COSTO_RED, g - b

def venta_neta(tokens, precio, liq): return desglose_venta(tokens, precio, liq)[0]

ESTAFA = ("liquidez", "sin compradores")   # motivos de cierre que cuentan como estafa o mercado muerto

# ---------------- MOTOR ----------------
class Motor:
    def __init__(self, ruta, api):
        self.api, self.lock = api, threading.RLock()
        self.db = sqlite3.connect(ruta, check_same_thread=False)
        self.db.executescript("create table if not exists kv(k text primary key,v text);"
                              "create table if not exists ev(t real,tipo text,sim text,agente text,txt text);"
                              "create table if not exists eq(t real,v real,sol real);")
        f = self.db.execute("select v from kv where k='s'").fetchone()
        self.S = json.loads(f[0]) if f else dict(caja=CAPITAL, inicio=time.time(), sol0=None, sol=None, pausa=False, pos={}, cerradas=[],
                                                 obs={}, ag={a: dict(rev=0, fren=0, ult="Todavía sin actividad") for a in AGENTES}, dia=None, dia0=CAPITAL)
        if not self.S["cerradas"] and not self.S["pos"] and self.S["caja"] == 10.0:
            self.S["caja"] = CAPITAL
            self.S["dia0"] = CAPITAL
        self.S.setdefault("entradas", [])
        self.S.setdefault("dia0", self.S["caja"])
        for nom in ("FINDER", "AUDITOR", "JUDGE", "STAGER", "CLOSER"):
            self.S.setdefault("ag", {}).setdefault(nom, dict(rev=0, fren=0, ult="Todavía sin actividad"))
        self.S.setdefault("descartadas", [])
        if "costos" not in self.S:   # historial previo: se estima comision y red (1 venta por operacion); el deslizamiento no se guardo
            k = dict(com=0.0, red=0.0, imp=0.0)
            for x in self.S["cerradas"] + list(self.S["pos"].values()):
                k["com"] += (x["usd"] - COSTO_RED) * COMISION; k["red"] += COSTO_RED
                if x["cobrado"] > 0: k["com"] += (x["cobrado"] + COSTO_RED) / (1 - COMISION) * COMISION; k["red"] += COSTO_RED
            self.S["costos"], self.S["costos_desde"] = k, time.time()
        for p in self.S["pos"].values(): p["stop"] = STOP   # las posiciones abiertas tambien usan el stop nuevo
        for mint, o in list(self.S["obs"].items()):
            r = o.get("res", {}).get("FINDER")
            if o.get("fin") and r and r[0] == "veto" and r[1].startswith("Regla 1"): o["fin"] = False   # vetadas por la regla vieja de liquidez: se revisan de nuevo
            elif any(v[0] == "veto" for v in o.get("res", {}).values()): self.descartar(mint)
        self.error, self.ult_scan, self.ult_guardia, self.ctx, self.cupo_ath = "", 0, 0, None, 0
        self.ev("SISTEMA", "", "", "Simulador iniciado")

    def descartar(self, mint):
        """Una moneda vetada sale del radar y queda anotada para no volver a entrar."""
        self.S["obs"].pop(mint, None)
        if mint not in self.S["descartadas"]:
            self.S["descartadas"] = (self.S["descartadas"] + [mint])[-5000:]

    def gasto(self, com, red, imp):
        k = self.S["costos"]; k["com"] += com; k["red"] += red; k["imp"] += imp

    def guardar(self):
        self.db.execute("insert or replace into kv values('s',?)", (json.dumps(self.S),)); self.db.commit()

    def ev(self, tipo, sim, ag, txt):
        self.db.execute("insert into ev values(?,?,?,?,?)", (time.time(), tipo, sim, ag, txt)); self.db.commit()
        if ag in self.S["ag"]: self.S["ag"][ag]["ult"] = f"{sim}: {txt}"

    def valor(self, p):   # sin operaciones en la ultima hora nadie paga ese precio: vale 0 hasta que vuelva a operarse
        return 0.0 if p.get("sin_ops") else venta_neta(p["tokens"], p["precio"], p["liq"])
    def total(self): return self.S["caja"] + sum(self.valor(p) for p in self.S["pos"].values())

    def freno(self):
        t, hoy = self.total(), time.strftime("%Y-%m-%d")
        if self.S["dia"] != hoy: self.S["dia"], self.S["dia0"] = hoy, t
        if t <= self.S["dia0"] * (1 - FRENO_DIA): return f"Freno del día: perdió más de {FRENO_DIA:.0%} hoy"
        h = time.localtime().tm_hour
        if HORARIO_CERRADO[0] <= h < HORARIO_CERRADO[1]: return f"Fuera de horario: no compra entre las {HORARIO_CERRADO[0]}:00 y las {HORARIO_CERRADO[1]}:00"
        x = self.ctx   # si el dato tiene mas de 1 h (la fuente fallo), no se usa para frenar
        if x and time.time() - x["t"] < 3600:
            if x["sol24"] <= FRENO_SOL_24H: return f"Freno de mercado: SOL {x['sol24']:+.1f}% en 24 h (límite {FRENO_SOL_24H}%)"
            if x["miedo"] < FRENO_MIEDO: return f"Freno de mercado: miedo extremo ({x['miedo']}/100, mínimo {FRENO_MIEDO})"
        return "Pausado por vos" if self.S["pausa"] else ""

    # --- escaneo ---
    def escanear(self):
        fallas, self.cupo_ath = 0, ATH_POR_ESCANEO
        if not self.ctx or time.time() - self.ctx["t"] > MERCADO_S:
            try:
                antes = self.freno(); self.ctx = self.api.general(); ahora = self.freno()
                if ahora != antes and "mercado" in (ahora + antes):
                    self.ev("SISTEMA", "", "", ahora + ": no compra hasta que mejore" if "mercado" in ahora else "Se levantó el freno de mercado: vuelve a comprar")
            except Exception:
                pass   # sin dato nuevo se sigue con el ultimo (vale 1 h)
        try:
            nuevas = self.api.nuevas()
        except Exception as e:
            nuevas, fallas = [], 1; self.error = f"No se pudo leer la lista de monedas ({type(e).__name__})"
        with self.lock:
            O = self.S["obs"]; ya = {x["mint"] for x in self.S["cerradas"]} | set(self.S["descartadas"]) | set(self.S["pos"])
            for k in [k for k, o in O.items() if not o["fin"] and time.time() - o["t"] > ESPERA_MAX * 60]:
                self.ev("DESCARTE", O[k]["m"]["simbolo"] if O[k]["m"] else k[:6], "FINDER", f"{ESPERA_MAX} min en espera sin cumplir las reglas: deja lugar a otra")
                self.descartar(k)
            for mint, links in nuevas:
                if mint not in O and mint not in ya:
                    O[mint] = dict(t=time.time(), links=links, hist=[], res={}, m=None, c=None, ct=0, fin=False, rev=[], fren=[])
            sobran = sorted(O, key=lambda k: (not O[k]["fin"], O[k]["t"]))
            for k in sobran[:max(0, len(O) - MAX_RADAR)]: del O[k]
            lista = [k for k in O if not O[k]["fin"]]
        try:
            ms = self.api.mercados(lista)
        except Exception as e:
            ms, fallas = {}, fallas + 1; self.error = f"Falla de datos ({type(e).__name__})"
        for mint, m in ms.items():
            try:
                if m: self.evaluar(mint, m)
            except Exception as e:
                fallas += 1; self.error = f"Falla de datos ({type(e).__name__})"
        if not fallas: self.error = ""
        with self.lock:
            self.ult_scan = time.time()
            self.db.execute("insert into eq values(?,?,?)", (time.time(), self.total(), self.S["sol"])); self.guardar()

    def evaluar(self, mint, m):
        with self.lock:
            o = self.S["obs"].get(mint)
            if o is None: return
            o["m"] = m; o["hist"] = (o["hist"] + [[time.time(), m["liq"], m["precio"]]])[-70:]
            if m["sol"]: self.S["sol"] = m["sol"]; self.S["sol0"] = self.S["sol0"] or m["sol"]
        res, c = {}, o["c"]
        if m["edad"] and m["edad"] > EDAD_MAX:   # maximo historico: se consulta cada 5 min por moneda y con cupo por escaneo
            if time.time() - o.get("at", 0) > 300 and self.cupo_ath > 0:
                self.cupo_ath -= 1
                try: o["ath"], o["at"] = self.api.ath(m["par"]), time.time()
                except Exception: pass
            if o.get("ath"): m["ath"] = max(o["ath"], m["precio"])
        for nom, fn in FUN.items():
            if nom == "AUDITOR" and (c is None or time.time() - o["ct"] > 600):
                try:
                    c = self.api.cadena(mint, m["par"]); o["c"], o["ct"] = c, time.time()
                except Exception:
                    res[nom] = ("espera", "El Auditor no recibió el informe de contrato"); break
            res[nom] = fn(o, m, c)
            if res[nom][0] != "ok": break
        with self.lock:
            for nom, (est, txt) in res.items():
                a = self.S["ag"][nom]
                if nom not in o["rev"]: o["rev"].append(nom); a["rev"] += 1
                if est != "ok" and nom not in o["fren"]: o["fren"].append(nom); a["fren"] += 1
                if (o["res"].get(nom) or [None])[0] != est: self.ev({"ok": "PASA", "espera": "ESPERA", "veto": "VETO"}[est], m["simbolo"], nom, txt)
            o["res"] = {k: list(v) for k, v in res.items()}
            if any(v[0] == "veto" for v in res.values()): self.descartar(mint); return
            if res.get("JUDGE", ("",))[0] == "ok": self.comprar(mint, m, res["JUDGE"][1])

    def comprar(self, mint, m, riesgo):
        S = self.S
        usd = round(self.total() * POSICION_PCT, 2)
        ahora = time.time()
        S["entradas"] = [t for t in S["entradas"] if t > ahora - 3600]
        if mint in S["pos"] or self.freno() or len(S["pos"]) >= MAX_ABIERTAS:
            return
        if len(S["entradas"]) >= MAX_ENTRADAS_HORA:
            return
        if S["caja"] < usd:
            return
        neto, r = (usd - COSTO_RED) * (1 - COMISION), m["liq"] / 2
        S["caja"] -= usd
        self.gasto((usd - COSTO_RED) * COMISION, COSTO_RED, neto * neto / (r + neto))
        S["pos"][mint] = dict(mint=mint, sim=m["simbolo"], url=m["url"], par=m["par"], usd=usd, tokens=neto / m["precio"] * r / (r + neto),
                              entrada=m["precio"], precio=m["precio"], liq=m["liq"], liq0=m["liq"], pico=m["precio"], t=time.time(),
                              stop=STOP, vendido=0, cobrado=0.0, faltas=0, riesgo=riesgo, h5=[], cerrar=False)
        S["entradas"].append(ahora)
        S["obs"][mint]["fin"] = True
        self.ev("COMPRA", m["simbolo"], "STAGER",
                f"Entrada ${usd:.2f}; stop {STOP}%; tamaño {POSICION_PCT:.0%} del libro. {riesgo}")
        self.guardar()

    # --- guardia: hilo propio, no espera al escaneo ---
    def vigilar(self):
        abiertas = list(self.S["pos"])
        try:   # una sola consulta para todas las posiciones
            ms = self.api.mercados(abiertas, {k: self.S["pos"][k]["par"] for k in abiertas if k in self.S["pos"]})
        except Exception:
            ms = {}
        for mint in abiertas:
            p = self.S["pos"].get(mint)
            if not p: continue
            try:   # si la consulta conjunta no la trajo, se confirma de a una antes de contarla como faltante
                m = ms.get(mint) or self.api.mercado(mint, p["par"])
            except Exception as e:
                self.error = f"La guardia no pudo leer {p['sim']} ({type(e).__name__})"; continue   # error de red: no es una estafa
            with self.lock:
                self.revisar(mint, p, m)
        self.ult_guardia = time.time()

    def revisar(self, mint, p, m):
        a = self.S["ag"]["CLOSER"]; a["rev"] += 1
        if m is None:
            p["faltas"] += 1
            if p["faltas"] >= 3: p["liq"] = 0; self.cerrar(mint, "La liquidez desapareció: pérdida total de lo que quedaba")
            return
        t = time.time(); antes = p.get("sin_ops")
        p.update(faltas=0, precio=m["precio"], liq=m["liq"], sin_ops=m["compras"] + m["ventas"] == 0)
        if p["sin_ops"] != bool(antes):
            self.ev("SISTEMA", p["sim"], "CLOSER", "Sin compras ni ventas en la última hora: se valúa en $0 y no se registran ventas" if p["sin_ops"] else "Volvió a operarse: se valúa otra vez a precio de mercado")
        if p["cerrar"] and p["sin_ops"]: return self.cerrar(mint, "Cierre manual sin compradores: se cobra $0")
        if p["sin_ops"]: return   # no se simulan ventas ni stops a un precio que nadie paga
        p["pico"] = max(p["pico"], m["precio"])
        p["h5"] = [x for x in p["h5"] if x[0] > t - 300] + [[t, m["precio"]]]
        pct = (p["precio"] / p["entrada"] - 1) * 100
        if p["cerrar"]: return self.cerrar(mint, "Cierre manual")
        # Retiro de liquidez (rug): el precio deja de significar algo, hay que salir con lo que quede
        if p["liq"] < p["liq0"] * (1 - LIQ_CAIDA / 100):
            return self.cerrar(mint, f"La liquidez cayó {100 * (1 - p['liq'] / p['liq0']):.0f}% desde la compra: posible retiro del creador")
        if pct <= p["stop"]: return self.cerrar(mint, f"Límite de pérdida ({pct:.0f}%); stop fijo")
        if pct >= TOMA_1 and p["vendido"] < 50:
            v, *k = desglose_venta(p["tokens"] / 2, p["precio"], p["liq"]); self.gasto(*k)
            p["tokens"] /= 2
            p["vendido"] = max(p["vendido"], 50)
            p["cobrado"] += v
            self.S["caja"] += v
            self.ev("VENTA", p["sim"], "CLOSER", f"Vendió 50% con el precio +{pct:.0f}%: cobró ${v:.2f}")
            self.guardar()
        if TOMA_2 and pct >= TOMA_2 and p["vendido"] >= 50 and p["vendido"] < 75:
            v, *k = desglose_venta(p["tokens"] / 2, p["precio"], p["liq"]); self.gasto(*k)
            p["tokens"] /= 2
            p["vendido"] = 75
            p["cobrado"] += v
            self.S["caja"] += v
            self.ev("VENTA", p["sim"], "CLOSER", f"Vendió 25% con el precio +{pct:.0f}%: cobró ${v:.2f}")
            self.guardar()
        if p["vendido"] >= 50 and p["precio"] < p["pico"] * (1 - TRAIL / 100):
            return self.cerrar(mint, f"Cayó {TRAIL}% desde el máximo")

    def cerrar(self, mint, motivo):
        p = self.S["pos"].pop(mint); v = self.valor(p); self.S["caja"] += v
        if v > 0: self.gasto(*desglose_venta(p["tokens"], p["precio"], p["liq"])[1:])
        g = p["cobrado"] + v - p["usd"]
        self.S["cerradas"].append(dict(mint=mint, sim=p["sim"], url=p["url"], abierta=p["t"], cerrada=time.time(), usd=p["usd"], cobrado=p["cobrado"] + v,
                                       ganancia=g, pct=100 * g / p["usd"], motivo=motivo, riesgo=p["riesgo"]))
        self.S["ag"]["CLOSER"]["fren"] += 1
        self.ev("VENTA", p["sim"], "CLOSER", f"{motivo}. Resultado ${g:+.2f}"); self.guardar()

    def accion(self, a, mint):
        with self.lock:
            if a == "pausa": self.S["pausa"] = not self.S["pausa"]; self.ev("SISTEMA", "", "", "Compras pausadas" if self.S["pausa"] else "Compras reanudadas")
            if a == "cerrar" and mint in self.S["pos"]: self.S["pos"][mint]["cerrar"] = True
            self.guardar()

    def cuadre(self):
        """De donde sale cada dolar: lo invertido, lo cobrado, lo que vale lo abierto y los costos pagados."""
        S, C, P = self.S, self.S["cerradas"], list(self.S["pos"].values())
        est = lambda x: x["pct"] <= -95 or any(w in x["motivo"].lower() for w in ESTAFA)   # perder casi todo de golpe no es un stop normal
        inv = sum(x["usd"] for x in C + P); cob = sum(x["cobrado"] for x in C + P); ab = sum(self.valor(p) for p in P)
        return dict(capital=CAPITAL, invertido=inv, cobrado=cob, caja=S["caja"], caja_dif=S["caja"] - (CAPITAL - inv + cob), abiertas=ab, saldo=S["caja"] + ab,
                    ganadas=sum(x["ganancia"] for x in C if x["ganancia"] > 0),
                    perdidas=sum(x["ganancia"] for x in C if x["ganancia"] <= 0 and not est(x)),
                    estafas=sum(x["ganancia"] for x in C if x["ganancia"] <= 0 and est(x)), n_estafas=sum(1 for x in C if x["ganancia"] <= 0 and est(x)),
                    no_realizado=sum(p["cobrado"] + self.valor(p) - p["usd"] for p in P), sin_ops=sum(1 for p in P if p.get("sin_ops")),
                    costos=S["costos"], costos_desde=S["costos_desde"])

    def foto(self):
        with self.lock:
            S = self.S; c = S["cerradas"]; eq = self.db.execute("select t,v,sol from eq order by t").fetchall()
            paso = max(1, len(eq) // 400)
            return dict(ahora=time.time(), capital=CAPITAL, total=self.total(), caja=S["caja"], inicio=S["inicio"], freno=self.freno(), pausa=S["pausa"], error=self.error, mercado=self.ctx, cuadre=self.cuadre(),
                        scan=self.ult_scan, guardia=self.ult_guardia, sol=S["sol"], sol0=S["sol0"], eq=eq[::paso] + eq[-1:],
                        agentes=[dict(n=a, d=d, **S["ag"][a]) for a, d in AGENTES.items()],
                        pos=[dict(p, valor=self.valor(p), gan=p["cobrado"] + self.valor(p) - p["usd"]) for p in S["pos"].values()],
                        cerradas=c[::-1][:200], n=len(c), descartadas=len(S["descartadas"]), gan=sum(x["ganancia"] > 0 for x in c), fees=dict(com=COMISION, red=COSTO_RED),
                        radar=[dict(mint=k, res=o["res"], m=o["m"], c=o["c"], fin=o["fin"], t=o["t"]) for k, o in S["obs"].items()],
                        ev=self.db.execute("select t,tipo,sim,agente,txt from ev order by rowid desc limit 150").fetchall())


def bucle(fn, cada, M):
    while True:
        t = time.time()
        try: fn()
        except Exception as e: M.error = f"Error interno: {type(e).__name__}: {e}"
        time.sleep(max(1, cada - (time.time() - t)))


def celda(x):   # evita que un nombre de moneda se ejecute como formula en Excel
    return "'" + x if isinstance(x, str) and x[:1] in "=+-@\t\r" else x


def servidor(M, puerto):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def sale(self, cuerpo, tipo, cod=200, extra=()):
            b = cuerpo.encode("utf-8"); self.send_response(cod)
            for k, v in [("Content-Type", tipo + "; charset=utf-8"), ("Content-Length", str(len(b))), ("Cache-Control", "no-store"), *extra]: self.send_header(k, v)
            self.end_headers(); self.wfile.write(b)
        def local(self): return self.headers.get("Host") in (f"localhost:{puerto}", f"127.0.0.1:{puerto}")
        def do_GET(self):
            if not self.local(): return self.sale("no", "text/plain", 403)
            if self.path == "/": return self.sale(open(os.path.join(AQUI, "panel.html"), encoding="utf-8").read(), "text/html")
            if self.path == "/api": return self.sale(json.dumps(M.foto()), "application/json")
            if self.path == "/datos.csv":
                with M.lock:
                    s = io.StringIO(); w = csv.writer(s); cols = ["sim", "mint", "abierta", "cerrada", "usd", "cobrado", "ganancia", "pct", "motivo", "riesgo"]
                    w.writerow(cols); f = lambda t: time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(t))
                    for x in M.S["cerradas"]: w.writerow([f(x[k]) if k in ("abierta", "cerrada") else celda(x[k]) for k in cols])
                return self.sale("﻿" + s.getvalue(), "text/csv", extra=[("Content-Disposition", "attachment; filename=operaciones.csv")])
            self.sale("no", "text/plain", 404)
        def do_POST(self):
            if not self.local() or self.headers.get("X-Panel") != "1" or self.path != "/accion": return self.sale("no", "text/plain", 403)
            try: d = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length") or 0), 2000)))
            except Exception: return self.sale("no", "text/plain", 400)
            M.accion(d.get("a"), d.get("mint")); self.sale("{}", "application/json")
    class Srv(ThreadingHTTPServer): allow_reuse_address = os.name != "nt"; daemon_threads = True
    return Srv(("127.0.0.1", puerto), H)


if __name__ == "__main__":
    try:
        M = Motor(os.path.join(AQUI, "simulador.db"), API()); srv = servidor(M, PUERTO)
    except OSError:
        print("El simulador ya esta abierto. Entra a http://localhost:%d" % PUERTO); webbrowser.open(f"http://localhost:{PUERTO}"); sys.exit(1)
    threading.Thread(target=bucle, args=(M.escanear, ESCANEO_S, M), daemon=True).start()
    threading.Thread(target=bucle, args=(M.vigilar, GUARDIA_S, M), daemon=True).start()
    print(f"\n  SIMULADOR FUNCIONANDO -> http://localhost:{PUERTO}\n  Deja esta ventana abierta. Para apagarlo, cerrala.\n")
    webbrowser.open(f"http://localhost:{PUERTO}")
    try: srv.serve_forever()
    except KeyboardInterrupt: pass
