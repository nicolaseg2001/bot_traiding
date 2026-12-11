// Copia el historial de simulador.db (SQLite, versión anterior) a Supabase. Se usa una sola vez.
// Uso: npm run migrar            (lee ./simulador.db)
//      npm run migrar -- otra.db
// Si Supabase ya tiene datos no hace nada, salvo que agregues --pisar (borra lo que haya en Supabase).
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import postgres from "postgres";

const args = process.argv.slice(2);
const pisar = args.includes("--pisar");
const ruta = args.find((a) => !a.startsWith("--")) ?? "simulador.db";
const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!DATABASE_URL) throw new Error("Falta DATABASE_URL (o POSTGRES_URL) en .env.local");

const lite = new DatabaseSync(ruta, { readOnly: true });
const s = postgres(DATABASE_URL, { prepare: false, onnotice: () => {} });

try {
  await s.unsafe(readFileSync(new URL("../supabase/esquema.sql", import.meta.url), "utf8"));
  const [{ n }] = await s`select (select count(*) from kv) + (select count(*) from ev) + (select count(*) from eq) as n`;
  if (Number(n) > 0 && !pisar) {
    console.log("Supabase ya tiene datos: no se copió nada. Para reemplazarlos: npm run migrar -- --pisar");
    process.exit(0);
  }
  const kv = lite.prepare("select k, v from kv").all();
  const ev = lite.prepare("select t, tipo, sim, agente, txt from ev order by rowid").all();
  const eq = lite.prepare("select t, v, sol from eq order by t").all();
  await s.begin(async (tx) => {
    if (pisar) await tx`truncate kv, ev, eq, acciones`;
    for (const { k, v } of kv) await tx`insert into kv (k, v) values (${k}, ${tx.json(JSON.parse(v))})`;
    for (let i = 0; i < ev.length; i += 1000) await tx`insert into ev ${tx(ev.slice(i, i + 1000).map((r) => ({ ...r })))}`;
    for (let i = 0; i < eq.length; i += 1000) await tx`insert into eq ${tx(eq.slice(i, i + 1000).map((r) => ({ ...r })))}`;
  });
  console.log(`Listo: ${kv.length} estado(s), ${ev.length} eventos y ${eq.length} puntos del saldo copiados a Supabase.`);
} finally {
  await s.end();
}
