// Tipos compartidos entre el motor (servidor) y el panel (navegador).

export type Estado = "ok" | "espera" | "veto";
export type Resultado = [Estado, string];

export interface Link { type?: string; url?: string; label?: string }

export interface Mercado {
  simbolo: string; nombre: string; par: string; url: string; dex: string; precio: number; liq: number;
  fdv: number; vol: number; compras: number; ventas: number; c5: number; c1h: number; c24: number;
  edad: number | null; sol: number | null; red: string; ath?: number;
}

export interface Cadena {
  riesgo: number | null; peligros: string[]; emitir: boolean; congelar: boolean; lp: number | null;
  top10: number; dev: number | null; insiders: number; rug: boolean; impuesto: number; trampa: boolean;
  holders: number | null;
}

export interface Obs {
  t: number; links: Link[]; hist: [number, number, number][]; res: Record<string, Resultado>;
  m: Mercado | null; c: Cadena | null; ct: number; fin: boolean; rev: string[]; fren: string[];
  ath?: number | null; at?: number;
}

export interface Posicion {
  mint: string; sim: string; costo_red: number; url: string; par: string; usd: number; tokens: number;
  entrada: number; precio: number; liq: number; liq0: number; pico: number; t: number; stop: number;
  vendido: number; cobrado: number; faltas: number; riesgo: string; h5: [number, number][]; cerrar: boolean;
  sin_ops?: boolean;
}

export interface Cerrada {
  mint: string; sim: string; url: string; abierta: number; cerrada: number; usd: number; cobrado: number;
  ganancia: number; pct: number; motivo: string; riesgo: string;
}

export interface Agente { rev: number; fren: number; ult: string }
export interface Costos { com: number; red: number; imp: number }

/** Estado completo que se guarda en la tabla kv (mismo formato que la versión en Python). */
export interface EstadoMotor {
  caja: number; inicio: number; sol0: number | null; sol: number | null; pausa: boolean;
  pos: Record<string, Posicion>; cerradas: Cerrada[]; obs: Record<string, Obs>; ag: Record<string, Agente>;
  dia: string | null; dia0: number; entradas: number[]; descartadas: string[];
  costos: Costos; costos_desde: number;
}

export interface Contexto { sol24: number; miedo: number; t: number }

export interface Cuadre {
  capital: number; invertido: number; cobrado: number; caja: number; caja_dif: number; abiertas: number; saldo: number;
  ganadas: number; perdidas: number; estafas: number; n_estafas: number; no_realizado: number; sin_ops: number;
  costos: Costos; costos_desde: number;
}

export type Evento = [number, string, string, string, string]; // t, tipo, sim, agente, txt

export interface Foto {
  ahora: number; capital: number; total: number; caja: number; inicio: number; freno: string;
  filtro: Record<string, number>; pausa: boolean; error: string; mercado: Contexto | null; cuadre: Cuadre;
  scan: number; guardia: number; sol: number | null; sol0: number | null; eq: [number, number, number | null][];
  agentes: (Agente & { n: string; d: string })[];
  pos: (Posicion & { valor: number; gan: number })[];
  cerradas: Cerrada[]; n: number; descartadas: number; gan: number; fees: { com: number; red: number };
  radar: { mint: string; res: Record<string, Resultado>; m: Mercado | null; c: Cadena | null; fin: boolean; t: number }[];
  ev: Evento[];
  fomo?: VistaFomo;
}

/** Una moneda que hay en la cuenta real de fomo. */
export interface TenenciaFomo { sim: string; dir: string; red: string; cant: number | null; precio: number | null; valor: number | null; var24: number | null }
/** Una posición de la cuenta real (abierta o cerrada), como la informa fomo. */
export interface PosicionFomo {
  id: string; sim: string; dir: string; abierta: boolean; cant: number | null;
  entrada: number | null; salida: number | null; precio: number | null; costo: number | null;
  realizada: number | null; noRealizada: number | null; desde: number | null; hasta: number | null;
}
/** Lo último que se leyó de fomo (kv 'fomo'). Los tiempos van en segundos. */
export interface CuentaFomo {
  usuario: string;
  tenencias: TenenciaFomo[]; total: number | null; porRed: Record<string, number>; completo: boolean | null;
  posiciones: PosicionFomo[];
  tT: number; tP: number; intento: number; error: string; creditos: number | null;
  /** El último error fue un corte momentáneo de fomo: se reintenta antes. */
  corto?: boolean;
}
export type VistaFomo = { configurado: false; falta: string[] } | ({ configurado: true; manualMin: number } & CuentaFomo);
