// Pruebas de estrés: rompe el motor a propósito, sin red y sin base de datos. Uso: npm run pruebas
import assert from "node:assert/strict";
import { CAPITAL, EXAMEN_MIN_OPS, JUGADAS, MAX_ABIERTAS, POSICION_PCT, PRECIO_VIEJO_S, RESERVA_PCT } from "../lib/config";
import type { Api } from "../lib/api";
import { escudo, type Orden } from "../lib/escudo";
import { elegir, examinar, firma, labAbrir, labNuevo, labRevisar } from "../lib/laboratorio";
import { Motor } from "../lib/motor";
import { regimen } from "../lib/regimen";
import type { Mercado, OpLab, Veredicto } from "../lib/tipos";

// Reloj controlado: 15:00 de Buenos Aires = 18:00 UTC (dentro del horario de compras)
const RealDate = Date;
let reloj = RealDate.UTC(2026, 11, 20, 18);
globalThis.Date = class extends RealDate {
  constructor(...a: []) { super(...((a.length ? a : [reloj]) as [])); }
  static now() { return reloj; }
} as DateConstructor;
const pasa = (s: number) => { reloj += s * 1000; };
const seg = () => reloj / 1000;

const mercado = (o: Partial<Mercado> = {}): Mercado => ({
  simbolo: "TEST", nombre: "Test", par: "par", url: "", dex: "x", precio: 1, liq: 50_000, fdv: 1e6, vol: 1000, compras: 10, ventas: 10,
  c5: 1, c1h: 5, c24: 5, edad: 60, sol: 60, red: "solana", leido: seg(), ...o,
});
let respuesta: () => Promise<Mercado | null> = async () => mercado();
const api = {
  mercados: async (ks: string[]) => { const m = await respuesta(); return Object.fromEntries(ks.map((k) => [k, m])); },
  mercado: async () => respuesta(),
} as unknown as Api;
const motor = () => {
  const M = new Motor(null, api);
  M.ctx = { sol24: 1, miedo: 50, t: seg(), regimen: "calma", motivo: "prueba" };
  M.S.sol = 60;
  return M;
};
const cuadra = (M: Motor) => assert.ok(Math.abs(M.cuadre().caja_dif) < 1e-9, "la caja no cuadra");
const op = (o: Partial<OpLab>, i: number): OpLab => ({
  t0: i * 1000, t1: i * 1000 + 500, jugada: "amplia", firma: firma("amplia"), regimen: "calma", mint: "m" + i, sim: "T", usd: 2, pct: 5, sol0: 100 - i / 20,
  sol1: 100 - (i + 1) / 20, motivo: "", ...o,
});

const casos: [string, () => Promise<string> | string][] = [
  ["Caída repentina: -80% entre dos lecturas", async () => {
    const M = motor();
    M.comprar("A", mercado(), "", "rapida");
    respuesta = async () => mercado({ precio: 0.2 });
    pasa(20); await M.vigilar();
    const x = M.S.cerradas[0];
    assert.ok(x.pct < -75); cuadra(M);
    return `vendió al precio que había (${x.pct.toFixed(0)}%), no al del stop (-5%). El tamaño de cada compra limita el daño a $${(-x.ganancia).toFixed(2)}`;
  }],
  ["Se retira la liquidez", async () => {
    const M = motor();
    M.comprar("A", mercado(), "", "amplia");
    respuesta = async () => null;
    for (let i = 0; i < 3; i++) await M.vigilar();
    assert.equal(M.S.cerradas[0].cobrado, 0); cuadra(M);
    return "a la tercera lectura sin mercado la da por perdida entera";
  }],
  ["Orden duplicada", () => {
    const M = motor();
    M.comprar("A", mercado(), "", "rapida"); M.comprar("A", mercado(), "", "rapida");
    assert.equal(Object.keys(M.S.pos).length, 1);
    assert.equal(M.S.caja, CAPITAL * (1 - POSICION_PCT));
    return `la segunda se bloqueó: "${Object.keys(M.bloqueos)[0]}"`;
  }],
  ["Stop salteado: el motor estuvo 2 h parado", async () => {
    const M = motor();
    M.comprar("A", mercado(), "", "rapida");
    pasa(7200); respuesta = async () => mercado({ precio: 0.7 });
    await M.vigilar();
    assert.match(M.S.cerradas[0].motivo, /Límite de pérdida/); cuadra(M);
    return `vende en la primera vuelta al volver, con la pérdida real (${M.S.cerradas[0].pct.toFixed(0)}%)`;
  }],
  ["Precio viejo", () => {
    const M = motor(), m = mercado();
    pasa(PRECIO_VIEJO_S + 5);
    M.comprar("A", m, "", "rapida"); M.probar("A", m, true);
    assert.equal(Object.keys(M.S.pos).length + Object.keys(M.lab.pruebas).length, 0);
    return "ni el libro ni el laboratorio compran";
  }],
  ["Datos del mercado de hace más de 1 h", () => {
    const M = motor();
    pasa(3700); M.comprar("A", mercado(), "", "rapida");
    assert.equal(Object.keys(M.S.pos).length, 0);
    return `bloqueado: "${M.freno()}"`;
  }],
  ["La fuente no contesta (timeout)", async () => {
    const M = motor();
    M.comprar("A", mercado(), "", "rapida"); M.probar("B", mercado(), true);
    respuesta = async () => { throw new DOMException("t", "TimeoutError"); };
    for (let i = 0; i < 5; i++) await M.vigilar();
    await assert.rejects(M.vigilarLab());
    assert.equal(M.S.pos.A.faltas, 0); assert.match(M.error, /no pudo leer/);
    assert.equal(Object.keys(M.lab.pruebas).length, 3);
    return "no lo confunde con una estafa: conserva la posición, avisa en el panel y reintenta";
  }],
  ["Zona horaria: servidor en UTC", () => {
    const antes = reloj, M = motor();
    reloj = RealDate.UTC(2026, 11, 21, 2, 30); M.ctx!.t = seg(); // 23:30 del día 20 en Buenos Aires
    assert.equal(M.freno(), ""); assert.equal(M.S.dia, "2026-12-20");
    reloj = RealDate.UTC(2026, 11, 21, 4, 30); M.ctx!.t = seg(); // 1:30 del 21
    assert.match(M.freno(), /Fuera de horario/); assert.equal(M.S.dia, "2026-12-21");
    reloj = antes;
    return "el día y el horario cerrado cambian con la hora de Buenos Aires";
  }],
  ["Venta parcial", async () => {
    const M = motor();
    M.comprar("A", mercado(), "", "paciente");
    const tk = M.S.pos.A.tokens;
    respuesta = async () => mercado({ precio: 2.1 });
    await M.vigilar(); await M.vigilar();
    assert.equal(M.S.pos.A.tokens, tk / 2); assert.equal(M.S.pos.A.vendido, 50); cuadra(M);
    return "vende la mitad una sola vez y la caja cuadra al centavo (el simulador no modela órdenes reales a medio llenar)";
  }],
  ["Escudo: pérdida del día de 3%", () => {
    const M = motor(); M.freno(); M.S.caja = 96.9;
    assert.match(M.freno(), /Freno del día/);
    pasa(86400); M.ctx!.t = seg(); assert.equal(M.freno(), "");
    return "frena hasta el día siguiente";
  }],
  ["Escudo: caída total de 15%", () => {
    const M = motor(); M.freno(); M.S.caja = 84.9;
    assert.match(M.freno(), /Apagado/);
    pasa(86400); M.S.caja = 99; M.ctx!.t = seg();
    assert.match(M.freno(), /Apagado/);
    M.accion("rearmar", null); assert.equal(M.freno(), "");
    return "queda apagado aunque se recupere y pasen los días; solo vuelve con tu botón";
  }],
  ["Escudo: tamaño, stop y máximo de posiciones", () => {
    const b: Orden = { mint: "A", m: mercado(), usd: 2, stop: -5, ahora: seg(), freno: "", total: 100, caja: 100, abiertas: [], entradasHora: 0 };
    assert.equal(escudo(b), "");
    for (const x of [{ usd: 100 * POSICION_PCT + 1 }, { caja: 100 * RESERVA_PCT + 1 }, { usd: NaN }, { stop: 0 }, { stop: NaN }, { caja: 1 }, { m: mercado({ precio: 0 }) }, { m: mercado({ leido: undefined }) },
      { m: mercado({ liq: 50 }) }, { abiertas: Array.from({ length: MAX_ABIERTAS }, (_, i) => "x" + i) }])
      assert.notEqual(escudo({ ...b, ...x }), "", JSON.stringify(x));
    return "10 órdenes mal armadas, 10 bloqueadas";
  }],
  ["Usa el 90% del libro y guarda el 10%", () => {
    const M = motor();
    for (let i = 0; i < MAX_ABIERTAS + 5; i++) M.comprar("M" + i, mercado(), "", "rapida");
    const usado = CAPITAL - M.S.caja;
    assert.equal(Object.keys(M.S.pos).length, MAX_ABIERTAS); cuadra(M);
    assert.ok(usado > 0.85 * CAPITAL && M.S.caja >= RESERVA_PCT * CAPITAL - 0.01, `usado ${usado}`);
    return `${MAX_ABIERTAS} monedas, $${usado.toFixed(2)} invertidos y $${M.S.caja.toFixed(2)} en reserva. Solo por costos el libro queda en $${M.total().toFixed(2)}`;
  }],
  ["La reserva no se toca aunque suban las posiciones", () => {
    const M = motor();
    for (let i = 0; i < MAX_ABIERTAS - 1; i++) M.comprar("M" + i, mercado(), "", "rapida");
    for (const p of Object.values(M.S.pos)) p.precio = 2; // el libro vale más, así que la reserva también tiene que ser mayor
    M.comprar("Z", mercado(), "", "rapida");
    assert.equal(M.S.pos.Z, undefined); assert.match(Object.keys(M.bloqueos)[0], /Reserva/);
    return `bloqueada: "${Object.keys(M.bloqueos)[0]}"`;
  }],
  ["Caída libre: no compra pero el laboratorio sigue", () => {
    const M = motor(); M.ctx!.regimen = "caida_libre";
    M.comprar("A", mercado(), "", "rapida"); M.probar("A", mercado(), true);
    assert.equal(Object.keys(M.S.pos).length, 0); assert.equal(Object.keys(M.lab.pruebas).length, Object.keys(JUGADAS).length);
    assert.equal(regimen(Array(19).fill(100).concat(60), -40, 50).r, "caida_libre");
    return "libro quieto, pruebas en marcha";
  }],
  ["Sin examen aprobado no se compra", () => {
    const M = motor(); M.corregir([]);
    assert.equal(M.plan().jugada, null);
    return "el Estratega no elige ninguna jugada";
  }],
  ["El examen no se deja engañar por la suerte", () => {
    const N = EXAMEN_MIN_OPS;
    const ex = (f: (i: number) => Partial<OpLab>, n = N) => examinar("amplia", Array.from({ length: n }, (_, i) => op(f(i), i)));
    const buena = ex((i) => ({ pct: i % 3 ? 6 : -5 }));
    assert.ok(buena.aprobada, buena.motivo);
    const no: [string, Veredicto][] = [
      ["pocas", ex(() => ({ pct: 50 }), N - 1)], ["suerte", ex((i) => ({ pct: i % 25 === 3 ? 60 : -1 }))],
      ["un tramo", ex((i) => ({ pct: i < N / 4 ? 40 : -3 }))], ["SOL mejor", ex((i) => ({ pct: i % 3 ? 6 : -5, sol0: 100 + i, sol1: 101 + i }))],
      ["versión vieja", ex(() => ({ firma: "otra" }))],
    ];
    for (const [q, v] of no) assert.ok(!v.aprobada, q);
    assert.equal(elegir([buena], "calma").jugada, "amplia"); assert.equal(elegir([buena], "nervioso").jugada, null);
    return "aprueba una jugada pareja y rechaza: pocas pruebas, 4 golpes de suerte, un solo tramo bueno, peor que SOL y versión cambiada";
  }],
  ["El laboratorio y el libro dan el mismo resultado", async () => {
    for (const j of Object.keys(JUGADAS)) {
      const M = motor(), L = labNuevo();
      M.comprar("A", mercado(), "", j);
      labAbrir(L, "A", mercado(), M.S.pos.A.usd, true, "calma", 60, seg());
      let ops: OpLab[] = [];
      for (const precio of [1.04, 1.12, 1.4, 2.2, 3, 1.8, 0.5]) {
        pasa(20); const m = mercado({ precio }); respuesta = async () => m;
        await M.vigilar(); ops = ops.concat(labRevisar(L, { A: m }, 60, seg()));
      }
      assert.ok(Math.abs(M.S.cerradas[0].pct - ops.find((x) => x.jugada === j)!.pct) < 1e-9, j);
    }
    return "idéntico en las tres jugadas";
  }],
];

let mal = 0;
for (const [n, f] of casos) {
  try { console.log(`✔ ${n}: ${await f()}`); } catch (e) { mal++; console.log(`✘ ${n}: ${e instanceof Error ? e.message : e}`); }
}
console.log(`\n${casos.length - mal} de ${casos.length} pruebas pasaron`);
process.exit(mal ? 1 : 0);
