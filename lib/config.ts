// ---------------- AJUSTES (todos los límites están acá) ----------------
export const CAPITAL = 100.0; // dólares virtuales iniciales
export const POSICION_PCT = 0.02; // 2% del libro actual: en memecoins se supone que cada compra se puede perder entera
export const MAX_ABIERTAS = 5; // posiciones al mismo tiempo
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
export const MAX_ENTRADAS_HORA = ESTRATEGIA === "rapida" ? 12 : 6; // entradas nuevas por hora (la rápida rota más)
export const SLIPPAGE_MAX = 0.03; // deslizamiento máximo permitido
export const ESCANEO_S = 20; // segundos entre escaneos de monedas nuevas
export const GUARDIA_S = 5; // segundos entre controles de posiciones abiertas
export const ESPERA_MAX = 20; // minutos que una moneda puede quedar en espera antes de descartarla
export const MAX_RADAR = 120; // monedas vigiladas a la vez
export const COMISION = 0.01; // 1% por compra y 1% por venta (supuesto: pozo + deslizamiento)
export const COSTO_RED = 0.02; // dólares fijos por cada orden en Solana (supuesto)
export const RED_CARA = 0.05; // no opera en una red cuya orden cuesta más del 5% de la compra
export const FRENO_DIA = 0.1; // si cae esto, no compra más hasta mañana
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
export const TOMA_2: number | null = null; // null = sin segunda venta
export const TRAIL = 35; // el resto corre sin techo hasta caer TRAIL% desde el máximo
export const LP_MIN = 90; // % mínimo de liquidez bloqueada o quemada
export const INSIDERS_MAX = 20; // % máximo en billeteras vinculadas entre sí
export const VOL_MAX = 3; // Regla 7: volumen de 1 h mayor a 3 veces la liquidez = compras y ventas falsas
export const SUBA_1H_MAX = 100; // Regla 7: ya subió más de 100% en 1 h = se llega tarde
export const FRENO_SOL_24H = -5; // freno de mercado: si SOL cayó más de 5% en 24 h compra a menor tamaño
export const FRENO_MIEDO = 20; // freno de mercado: con miedo debajo de 20 compra a menor tamaño
export const SIN_COMPRAS_MIEDO = 0; // con miedo debajo de esto no compra nada (0 = desactivado: con miedo compra a menor tamaño por FRENO_MIEDO). Gana sobre FRENO_MIEDO
export const PREFILTRO_REVISAR = 600; // una moneda que no cumple se vuelve a mirar a los 10 min
export const FRENO_FACTOR = 0.5; // con mercado malo compra a la mitad del tamaño
export const MERCADO_S = 600; // cada cuántos segundos se consulta el estado general del mercado
export const PUERTO = 8777;
/** Zona horaria para el horario cerrado, el freno del día y el CSV (el servidor de Vercel está en UTC). */
export const ZONA = process.env.ZONA_HORARIA || "America/Argentina/Buenos_Aires";
/** Cada cuánto Supabase despierta al motor (pg_cron). Una vuelta = escaneo + guardia de posiciones. */
export const VUELTA_S = 20;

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
  FINDER: "Escanea pares nuevos y aplica las reglas 1, 2 y 7",
  AUDITOR: "Revisa contrato y tenedores (RugCheck en Solana, GoPlus en las otras redes) y aplica las reglas 3 a 6",
  JUDGE: "Puntúa sobrevivientes y exige 80 o más",
  STAGER: `Calcula el ${Math.round(POSICION_PCT * 100)}% del libro y fija el stop antes de entrar`,
  CLOSER: ESTRATEGIA === "rapida"
    ? `Compara el precio en cada vuelta: corta en ${RAPIDA_STOP}%, asegura ganancia desde +${RAPIDA_TOMA}% y no pasa los ${RAPIDA_MIN} min`
    : "Vigila salidas, stops y transferencia del creador",
};
