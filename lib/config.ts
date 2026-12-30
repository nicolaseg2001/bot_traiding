// ---------------- AJUSTES (todos los límites están acá) ----------------
export const CAPITAL = 100.0; // dólares virtuales iniciales
export const RESERVA_PCT = 0.1; // ESCUDO: 10% del libro que nunca se invierte
export const MAX_ABIERTAS = 15; // monedas al mismo tiempo: el 90% restante se reparte en partes iguales entre ellas
/** Tamaño de cada compra: 90% / 15 = 6% del libro. Cada compra se puede perder entera: con menos monedas, cada golpe pega más fuerte. */
export const POSICION_PCT = (1 - RESERVA_PCT) / MAX_ABIERTAS;
/** Qué estrategia usa el motor:
 *  "rapida"   = entra solo si el precio viene subiendo en los últimos escaneos y sale enseguida:
 *               pérdida chica (RAPIDA_STOP), asegura ganancia apenas llega a RAPIDA_TOMA y no espera más de RAPIDA_MIN.
 *  "paciente" = la de siempre: stop -35%, vende la mitad al doble y el resto corre con TRAIL. */
export const ESTRATEGIA: "rapida" | "paciente" = "rapida";
// --- estrategia rápida: solo estos 3 se ajustan ---
export const RAPIDA_TOMA = 10; // % de suba del precio desde la compra en que empieza a asegurar la ganancia
export const RAPIDA_STOP = -5; // % de baja del precio en que vende para cortar la pérdida (más cerca de 0 = vende por ruido)
export const RAPIDA_MIN = 10; // minutos máximos con la posición abierta: si no arrancó, se libera la plata
// Regla 2 en la rápida: una moneda de más de 6 h también entra sin estar en máximo histórico si sube esto en 1 h (y en 5 min)
export const RAPIDA_SUBA_VIEJA = 10;
// derivados (no tocar): el seguimiento es un tercio de la toma; la protección se arma a la mitad de la toma
export const RAPIDA_TRAIL = RAPIDA_TOMA / 3; // % de caída desde el máximo que se tolera una vez alcanzada la toma
export const RAPIDA_IMPULSO = 3; // escaneos seguidos con precio en suba para entrar (cada escaneo son VUELTA_S segundos)
export const MAX_ENTRADAS_HORA = ESTRATEGIA === "rapida" ? 60 : 6; // entradas nuevas por hora (15 monedas de hasta 10 min cada una pueden rotar 90 veces)
export const SLIPPAGE_MAX = 0.03; // deslizamiento máximo permitido
export const ESCANEO_S = 20; // segundos entre escaneos de monedas nuevas
export const GUARDIA_S = 5; // segundos entre controles de posiciones abiertas
export const ESPERA_MAX = 20; // minutos que una moneda puede quedar en espera antes de descartarla
export const MAX_RADAR = 120; // monedas vigiladas a la vez
export const COMISION = 0.01; // 1% por compra y 1% por venta (supuesto: pozo + deslizamiento)
export const COSTO_RED = 0.02; // dólares fijos por cada orden en Solana (supuesto)
export const RED_CARA = 0.05; // no opera en una red cuya orden cuesta más del 5% de la compra
export const FRENO_DIA = 0.03; // ESCUDO: si en el día pierde 3%, no compra más hasta mañana
export const FRENO_TOTAL = 0.15; // ESCUDO: si cae 15% desde el saldo máximo se apagan las compras hasta que vos las rearmes en el panel
export const PRECIO_VIEJO_S = 30; // ESCUDO: no compra con un precio leído hace más de estos segundos
export const EDAD_MIN = 0;
export const EDAD_MAX = 6 * 60; // minutos: con más de 6 h solo entra si está en máximo histórico
export const ATH_MARGEN = 3; // % debajo del máximo histórico que todavía cuenta como "en máximo"
export const ATH_POR_ESCANEO = 4; // consultas de historial por escaneo (límite público de GeckoTerminal: 30 por minuto)
export const HORARIO_CERRADO: [number, number] = [1, 8]; // sin compras entre la 1:00 y las 8:00, hora local
export const LIQ_MIN = 20_000;
export const TOP10_MAX = 25; // % máximo de los 10 mayores (sin pozo ni curva)
export const DEV_MAX = 5; // % máximo del creador
export const LIQ_CAIDA = 40; // si la liquidez cae este % desde la compra, vende todo
export const STOP = -35; // stop % (estrategia paciente)
export const TOMA_1 = 100; // vende 50% en TOMA_1 (recupera lo invertido)
export const TRAIL = 35; // el resto corre sin techo hasta caer TRAIL% desde el máximo
export const LP_MIN = 90; // % mínimo de liquidez bloqueada o quemada
export const INSIDERS_MAX = 20; // % máximo en billeteras vinculadas entre sí
export const VOL_MAX = 3; // Regla 7: volumen de 1 h mayor a 3 veces la liquidez = compras y ventas falsas
export const SUBA_1H_MAX = 100; // Regla 7: ya subió más de 100% en 1 h = se llega tarde
export const FRENO_SOL_24H = -5; // si SOL cayó más de 5% en 24 h, el régimen es "nervioso"
export const FRENO_MIEDO = 20; // con miedo debajo de 20, el régimen es "nervioso"
export const SIN_COMPRAS_MIEDO = 0; // con miedo debajo de esto no compra nada (0 = desactivado: con miedo compra a menor tamaño por FRENO_MIEDO). Gana sobre FRENO_MIEDO
/** VIGÍA: qué tan grande compra según el régimen del mercado (1 = tamaño normal, 0 = no compra).
 *  El régimen sale de SOL (velas diarias de Coinbase + variación de 24 h) y del índice de miedo. */
export const REGIMEN_FACTOR = { calma: 1, lateral: 1, nervioso: 0.5, caida_libre: 0 };
export const CAIDA_24H = -12; // SOL cae esto en 24 h = caída libre
export const CAIDA_7D = -25; // SOL está esto debajo de su máximo de 7 días = caída libre
export const VOL_NERVIOSA = 6; // movimiento diario típico de SOL (desvío de 7 días, en %) desde el que el mercado está nervioso
export const BANDA_LATERAL = 5; // SOL a menos de este % de su promedio de 20 días = lateral
export const PREFILTRO_REVISAR = 600; // una moneda que no cumple se vuelve a mirar a los 10 min
export const MERCADO_S = 600; // cada cuántos segundos se consulta el estado general del mercado
export const PUERTO = 8777;
/** Zona horaria para el horario cerrado, el freno del día y el CSV (el servidor de Vercel está en UTC). */
export const ZONA = process.env.ZONA_HORARIA || "America/Argentina/Buenos_Aires";
/** Cada cuánto Supabase despierta al motor (pg_cron). Una vuelta = escaneo + guardia de posiciones. */
export const VUELTA_S = 20;

/** JUGADAS: maneras de operar que compiten en el laboratorio. Cambiar un número acá empieza su examen de cero:
 *  los resultados viejos no cuentan para la versión nueva (si no, sería elegir números mirando las respuestas).
 *  tipo "rapida" = sale entera; "paciente" = vende la mitad en `toma` y el resto sigue con `trail`. */
export interface Jugada { tipo: "rapida" | "paciente"; stop: number; toma: number; trail: number; minutos: number | null; impulso: boolean }
export const JUGADAS: Record<string, Jugada> = {
  rapida: { tipo: "rapida", stop: RAPIDA_STOP, toma: RAPIDA_TOMA, trail: RAPIDA_TRAIL, minutos: RAPIDA_MIN, impulso: true },
  // hipótesis: objetivo grande para que los costos pesen menos. Sin pedir impulso, que aparece cerca de una vez por día y demoraría meses el examen
  amplia: { tipo: "rapida", stop: -12, toma: 30, trail: 10, minutos: 60, impulso: false },
  paciente: { tipo: "paciente", stop: STOP, toma: TOMA_1, trail: TRAIL, minutos: null, impulso: false },
};
/** EXAMEN: true = el libro de $100 solo compra con una jugada aprobada; mientras tanto el laboratorio las prueba todas sin tocar el saldo.
 *  false = compra siempre con ESTRATEGIA, como antes. */
export const EXAMEN_OBLIGATORIO: boolean = true;
export const EXAMEN_MIN_OPS = 100; // operaciones mínimas de una jugada para rendir
export const EXAMEN_MIN_REGIMEN = 30; // y mínimo en el régimen actual para poder usarla
export const EXAMEN_PERIODOS = 4; // tramos de tiempo en que se parte el examen
export const EXAMEN_PERIODOS_OK = 3; // en cuántos tramos tiene que ganar plata y además ganarle a tener SOL
export const EXAMEN_SIN_MEJORES = 3; // tiene que seguir ganando aunque se borren sus 3 mejores operaciones (anti suerte)
export const EXAMEN_S = 1800; // cada cuántos segundos se vuelve a corregir
export const LAB_MAX = 150; // pruebas abiertas a la vez
export const LAB_MAX_H = 72; // una prueba se cierra a precio de mercado a las 72 h
export const LAB_REPETIR_H = 24; // la misma moneda no se vuelve a probar con la misma jugada antes de esto
/** Hora local (ZONA) del parte del día. Va al panel y, si cargaste TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID, a Telegram. */
export const PARTE_HORA = 9;

/** Cuenta real de fomo, solo lectura, a través de fomoapi.io (variables FOMOAPI_KEY y FOMO_USUARIO).
 *  La clave gratis trae 250.000 créditos por mes y cada lectura cuesta 250 (unas 1.000 lecturas).
 *  Con 60 y 240 minutos se gastan unos 225.000 por mes y sobra para actualizar a mano. */
export const FOMO_TENENCIAS_MIN = 60; // cada cuánto se leen las tenencias
export const FOMO_POSICIONES_MIN = 240; // cada cuánto se leen las operaciones
export const FOMO_MANUAL_MIN = 10; // espera mínima entre lecturas pedidas con el botón del panel
export const FOMO_REINTENTO_MIN = 15; // después de un error, cuánto esperar antes de volver a probar
export const FOMO_REINTENTO_CORTO_MIN = 3; // si fomo no contestó a tiempo (503): esos reintentos no gastan créditos

/** Redes: id en DexScreener -> [id en GeckoTerminal, id de cadena en GoPlus, costo supuesto por orden en dólares].
 *  Solana se audita con RugCheck; las demás con GoPlus. Una red que no está acá no se opera: no se puede auditar. */
export const REDES: Record<string, [string, string | null, number]> = {
  solana: ["solana", null, 0.02],
  ethereum: ["eth", "1", 3.0],
  bsc: ["bsc", "56", 0.1],
  base: ["base", "8453", 0.05],
  arbitrum: ["arbitrum", "42161", 0.05],
  polygon: ["polygon_pos", "137", 0.02],
  optimism: ["optimism", "10", 0.05],
  avalanche: ["avax", "43114", 0.05],
  robinhood: ["robinhood", "4663", 0.05],
  sonic: ["sonic", "146", 0.05],
  abstract: ["abstract", "2741", 0.05],
  berachain: ["berachain", "80094", 0.05],
  linea: ["linea", "59144", 0.05],
  blast: ["blast", "81457", 0.05],
  unichain: ["unichain", "130", 0.05],
  monad: ["monad", "143", 0.05],
  zksync: ["zksync", "324", 0.05],
  mantle: ["mantle", "5000", 0.05],
};
export const DE_GECKO: Record<string, string> = Object.fromEntries(Object.entries(REDES).map(([k, v]) => [v[0], k]));

/** Solana guarda la dirección sola (compatible con lo anterior); las otras redes llevan "red:" adelante.
 *  En redes tipo Ethereum la dirección va en minúsculas: GeckoTerminal y DexScreener la escriben distinto
 *  y sin esto la misma moneda entraba dos veces al radar. */
export const clave = (red: string, dir: string) => (red === "solana" ? dir : `${red}:${dir.toLowerCase()}`);
/** Lleva una clave guardada por versiones anteriores a la forma actual. */
export const normalizar = (k: string) => {
  const i = k.indexOf(":");
  return i >= 0 ? clave(k.slice(0, i), k.slice(i + 1)) : k;
};
export const partes = (k: string): [string, string] => {
  const i = k.indexOf(":");
  return i >= 0 ? [k.slice(0, i), k.slice(i + 1)] : ["solana", k];
};
export const costoRed = (k: string) => (REDES[partes(k)[0]] ?? [0, 0, COSTO_RED])[2] as number;

export const AGENTES: Record<string, string> = {
  VIGIA: "Mira SOL y el miedo del mercado y dice el régimen: calma, lateral, nervioso o caída libre",
  FINDER: "Escanea pares nuevos y aplica las reglas 1, 2 y 7",
  AUDITOR: "Revisa contrato y tenedores (RugCheck en Solana, GoPlus en las otras redes) y aplica las reglas 3 a 6",
  JUDGE: "Puntúa sobrevivientes y exige 80 o más",
  LAB: "Prueba todas las jugadas con precios reales y costos, sin tocar el saldo, y les toma examen",
  ESTRATEGA: "Elige la jugada aprobada para el régimen actual; si no hay ninguna, no se compra",
  ESCUDO: "Revisa cada orden antes de comprar: apagado, pérdida del día, tamaño, stop, precio viejo y duplicados",
  STAGER: `Ejecuta la compra simulada (${Math.round(POSICION_PCT * 100)}% del libro) solo si el Escudo la aprobó`,
  CLOSER: "Vigila las posiciones abiertas y vende según la jugada con que se compró",
};
