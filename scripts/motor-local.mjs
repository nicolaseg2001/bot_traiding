// Para desarrollar en tu PC: hace lo mismo que el cron de Supabase, llamando a tu `npm run dev` cada 20 s.
// Uso (en otra terminal, con `npm run dev` corriendo): npm run motor
// Ojo: si el cron de Supabase también está activo, los dos comparten la misma base y se turnan (nunca corren a la vez).
const url = process.env.MOTOR_URL || "http://localhost:8777/api/tick";
const secreto = process.env.CRON_SECRET;
if (!secreto) throw new Error("Falta CRON_SECRET en .env.local");

async function vuelta() {
  const t = Date.now();
  try {
    const r = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${secreto}` } });
    const d = await r.json().catch(() => ({}));
    console.log(new Date().toLocaleTimeString(), r.status, d.motivo ?? "", d.ms ? `${d.ms} ms` : "");
  } catch (e) {
    console.log(new Date().toLocaleTimeString(), "sin respuesta:", e.message, "(¿está corriendo npm run dev?)");
  }
  setTimeout(vuelta, Math.max(1000, 20_000 - (Date.now() - t)));
}
console.log(`Motor local: llamando a ${url} cada 20 s. Ctrl+C para frenar.`);
vuelta();
