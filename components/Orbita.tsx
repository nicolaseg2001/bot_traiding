"use client";
// Órbita animada: cada moneda vigilada gira en un anillo según cuántos agentes la aprobaron (adentro = más acuerdo).
import { useEffect, useRef } from "react";
import type { Foto } from "@/lib/tipos";
import { estado, hash, okN } from "./formato";

interface Punto { a: number; s: number; r: number; k: number; est: string; c: string; lab: string; pos?: boolean }

function puntos(d: Foto): Punto[] {
  const L: Punto[] = [];
  for (const o of d.radar) {
    if (!o.m || d.pos.some((p) => p.mint === o.mint)) continue;
    const e = estado(o), n = okN(o);
    const r = e === "veto" ? 0.98 : [0.8, 0.6, 0.4, 0.2][Math.min(3, n)];
    L.push({
      a: hash(o.mint) * 6.283, s: 0.00004 + 0.00012 * (1 - r), r: r + (hash(o.mint + "r") - 0.5) * 0.07, k: n, est: e,
      c: e === "veto" ? "#ff7b66" : e === "espera" ? "#f3c04f" : "#4ff0b0", lab: n >= 2 && e !== "veto" ? o.m.simbolo : "",
    });
  }
  for (const p of d.pos) L.push({ a: hash(p.mint) * 6.283, s: 0.00025, r: 0.1, k: 3, pos: true, est: "ok", c: "#ffffff", lab: p.sim });
  return L;
}

export default function Orbita({ d }: { d: Foto }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const orb = useRef<Punto[]>([]);
  const redibujar = useRef<(() => void) | null>(null);

  useEffect(() => {
    orb.current = puntos(d);
    redibujar.current?.();
  }, [d]);

  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const cx = el.getContext("2d")!;
    const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const POLV = Array.from({ length: 1100 }, () => {
      const r = Math.pow(Math.random(), 0.8);
      return { r: 0.12 + r * 0.98, a: Math.random() * 6.283, s: (0.0006 + Math.random() * 0.0012) * (1.25 - r), al: 0.08 + Math.random() * 0.35, z: Math.random() < 0.8 ? 1 : 1.6 };
    });
    const mono = getComputedStyle(document.body).getPropertyValue("--mono");
    let raf = 0;

    const dibuja = (t: number) => {
      const w = el.clientWidth, h = el.clientHeight, dp = devicePixelRatio || 1;
      if (el.width !== w * dp || el.height !== h * dp) {
        el.width = w * dp;
        el.height = h * dp;
      }
      cx.setTransform(dp, 0, 0, dp, 0, 0);
      cx.clearRect(0, 0, w, h);
      const ox = w / 2, oy = h * 0.52, R = Math.min(w * 0.46, h * 0.95), k = 0.42, T = quieto ? 0 : t;
      cx.lineWidth = 1;
      [0.2, 0.4, 0.6, 0.8, 0.98].forEach((r, i) => {
        cx.strokeStyle = `rgba(79,240,176,${i === 4 ? 0.07 : 0.12})`;
        cx.beginPath();
        cx.ellipse(ox, oy, R * r, R * r * k, 0, 0, 6.283);
        cx.stroke();
      });
      for (const p of POLV) {
        const a = p.a + T * p.s;
        cx.fillStyle = `rgba(120,240,200,${p.al})`;
        cx.fillRect(ox + Math.cos(a) * R * p.r, oy + Math.sin(a) * R * p.r * k, p.z, p.z);
      }
      const g = cx.createRadialGradient(ox, oy, 0, ox, oy, R * 0.17);
      g.addColorStop(0, "rgba(255,123,102,.55)");
      g.addColorStop(0.45, "rgba(255,123,102,.12)");
      g.addColorStop(1, "rgba(255,123,102,0)");
      cx.fillStyle = g;
      cx.beginPath();
      cx.ellipse(ox, oy, R * 0.17, R * 0.17, 0, 0, 6.283);
      cx.fill();
      cx.fillStyle = "#ff7b66";
      cx.beginPath();
      cx.arc(ox, oy, 7, 0, 6.283);
      cx.fill();
      cx.strokeStyle = "rgba(255,123,102,.45)";
      cx.beginPath();
      cx.arc(ox, oy, 14 + Math.sin(T / 500) * 2, 0, 6.283);
      cx.stroke();
      const pts = orb.current
        .map((o) => {
          const a = o.a + T * o.s;
          return { ...o, x: ox + Math.cos(a) * R * o.r, y: oy + Math.sin(a) * R * o.r * k, d: Math.sin(a) };
        })
        .sort((p, q) => p.d - q.d);
      cx.font = "600 10px " + mono;
      for (const p of pts) {
        const sz = p.pos ? 5.5 : 3 + Math.min(3, p.k);
        cx.shadowColor = p.c;
        cx.shadowBlur = p.pos ? 16 : 8;
        cx.fillStyle = p.c;
        cx.globalAlpha = p.est === "veto" ? 0.55 : 1;
        cx.beginPath();
        cx.arc(p.x, p.y, sz, 0, 6.283);
        cx.fill();
        cx.shadowBlur = 0;
        if (p.lab) {
          cx.fillStyle = p.pos ? "#ffffff" : "#bfe9da";
          cx.fillText(p.lab, p.x + 8, p.y - 6);
        }
        cx.globalAlpha = 1;
      }
      if (!quieto) raf = requestAnimationFrame(dibuja);
    };

    if (quieto) {
      redibujar.current = () => dibuja(0);
      const alCambiar = () => dibuja(0);
      addEventListener("resize", alCambiar);
      dibuja(0);
      return () => {
        removeEventListener("resize", alCambiar);
        redibujar.current = null;
      };
    }
    raf = requestAnimationFrame(dibuja);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={cv} />;
}
