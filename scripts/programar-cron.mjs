// Programa en Supabase (pg_cron + pg_net) la llamada a /api/tick cada 20 segundos. Se corre una vez después de publicar.
// Uso: npm run cron -- https://tu-proyecto.vercel.app
//      npm run cron -- --quitar        (deja de llamar al motor)
import postgres from "postgres";

const arg = process.argv[2];
const { CRON_SECRET } = process.env;
const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!DATABASE_URL || !CRON_SECRET) throw new Error("Faltan DATABASE_URL (o POSTGRES_URL) o CRON_SECRET en .env.local");
if (!arg) throw new Error("Falta la dirección publicada. Ejemplo: npm run cron -- https://tu-proyecto.vercel.app");

const s = postgres(DATABASE_URL, { prepare: false, onnotice: () => {} });
try {
  await s`create extension if not exists pg_cron`;
  await s`create extension if not exists pg_net`;
  await s`select cron.unschedule(jobid) from cron.job where jobname = 'mesa-de-agentes'`;
  if (arg === "--quitar") {
    console.log("Listo: Supabase ya no despierta al motor.");
  } else {
    const url = new URL("/api/tick", arg).toString();
    const cuerpo = `select net.http_post(url := ${lit(url)}, headers := jsonb_build_object('Authorization', ${lit("Bearer " + CRON_SECRET)}), timeout_milliseconds := 60000)`;
    await s`select cron.schedule('mesa-de-agentes', '20 seconds', ${cuerpo})`;
    console.log(`Listo: Supabase llama a ${url} cada 20 segundos.`);
  }
} finally {
  await s.end();
}

function lit(x) {
  return "'" + String(x).replace(/'/g, "''") + "'";
}
