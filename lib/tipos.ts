// Tipos compartidos entre el motor (servidor) y el panel (navegador).

import type { Regimen } from "./regimen";

export type Estado = "ok" | "espera" | "veto";
export type Resultado = [Estado, string];

export interface Link { type?: string; url?: string; label?: string }

export interface Mercado {
  simbolo: string; nombre: string; par: string; url: string; dex: string; precio: number; liq: number;
  fdv: number; vol: number; compras: number; ventas: number; c5: number; c1h: number; c24: number;
  edad: number | null; sol: number | null; red: string; ath?: number;
  /** Cuándo se leyó este precio (segundos). */
  leido?: number;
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
  /** Con qué jugada de config.JUGADAS se compró. */
  jugada?: string;
}

export interface Cerrada {
  mint: string; sim: string; url: string; abierta: number; cerrada: number; usd: number; cobrado: number;
  ganancia: number; pct: number; motivo: string; riesgo: string; jugada?: string;
}

export interface Agente { rev: number; fren: number; ult: string }
export interface Costos { com: number; red: number; imp: number }

/** Estado completo que se guarda en la tabla kv (mismo formato que la versión en Python). */
export interface EstadoMotor {
  caja: number; inicio: number; sol0: number | null; sol: number | null; pausa: boolean;
  pos: Record<string, Posicion>; cerradas: Cerrada[]; obs: Record<string, Obs>; ag: Record<string, Agente>;
  dia: string | null; dia0: number; entradas: number[]; descartadas: string[];
  costos: Costos; costos_desde: number;
  /** Saldo máximo alcanzado: de ahí se mide el freno total. */
  maximo?: number;
  /** Motivo del apagado del ESCUDO ("" = encendido). Solo lo levanta el botón "Rearmar" del panel. */
  apagado?: string;
}

export interface Contexto { sol24: number; miedo: number; t: number; regimen?: Regimen; motivo?: string }

/** Una prueba abierta del laboratorio. */
export interface Prueba { p: Posicion; firma: string; regimen: Regimen; sol0: number }
/** kv 'lab': pruebas abiertas y monedas ya probadas (clave "jugada|moneda"). */
export interface LabEstado { pruebas: Record<string, Prueba>; vistos: Record<string, number> }
/** Una prueba cerrada (tabla lab). pct = resultado neto de costos sobre lo invertido. */
export interface OpLab {
  t0: number; t1: number; jugada: string; firma: string; regimen: Regimen; mint: string; sim: string; usd: number;
  pct: number; sol0: number; sol1: number; motivo: string;
}
export interface Veredicto {
  jugada: string; n: number; media: number; acierto: number; bot: number; sol: number; dd: number; ddSol: number;
  periodos: { desde: number; hasta: number; n: number; media: number; bot: number; sol: number }[];
  porRegimen: Partial<Record<Regimen, { n: number; media: number }>>; aprobada: boolean; motivo: string;
}
/** Lo que decidió el equipo, para el panel. */
export interface Equipo {
  examen: Veredicto[]; abiertas: number; jugada: string | null; motivo: string; obligatorio: boolean;
  apagado: string; parte: { t: number; texto: string } | null;
}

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
  equipo: Equipo;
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
