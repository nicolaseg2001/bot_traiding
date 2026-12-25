// Conexión a Postgres (Supabase). La URL va en la variable DATABASE_URL.
import "server-only";
import postgres from "postgres";

/** DATABASE_URL, o POSTGRES_URL si la conexión la creó la integración de Supabase en Vercel.
 *  Se sacan parámetros propios de esa integración (supa, pgbouncer) que Postgres no reconoce. */
export function urlBase(): string {
  const cruda = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!cruda) throw new Error("Falta DATABASE_URL (o POSTGRES_URL): cargá la conexión de Supabase en .env.local o en Vercel");
  const u = new URL(cruda);
  for (const p of ["supa", "pgbouncer"]) u.searchParams.delete(p);
  return u.toString();
}

const g = globalThis as unknown as { __sql?: postgres.Sql; __esquema?: Promise<void> };

/** Un solo cliente por proceso. prepare:false porque el pooler de Supabase (puerto 6543) no admite sentencias preparadas. */
export function sql(): postgres.Sql {
  if (!g.__sql) {
    g.__sql = postgres(urlBase(), { prepare: false, max: 3, idle_timeout: 20, connect_timeout: 15, onnotice: () => {} });
  }
  return g.__sql;
}

/** Crea las tablas si no existen (se ejecuta una vez por proceso). Mismo esquema que supabase/esquema.sql. */
export function esquema(): Promise<void> {
  g.__esquema ??= (async () => {
    const s = sql();
    await s`create table if not exists kv (k text primary key, v jsonb not null)`;
    await s`create table if not exists ev (id bigserial primary key, t double precision not null, tipo text, sim text, agente text, txt text)`;
    await s`create table if not exists eq (id bigserial primary key, t double precision not null, v double precision, sol double precision)`;
    await s`create index if not exists eq_t on eq (t)`;
    await s`create table if not exists acciones (id bigserial primary key, a text not null, mint text, creada timestamptz default now())`;
    await s`create table if not exists bloqueo (nombre text primary key, hasta timestamptz not null)`;
    await s`create table if not exists lab (id bigserial primary key, t0 double precision not null, t1 double precision not null, jugada text not null, firma text not null, regimen text not null, mint text, sim text, usd double precision, pct double precision not null, sol0 double precision, sol1 double precision, motivo text)`;
    await s`create index if not exists lab_firma on lab (firma, t1)`;
    // Sin políticas: la API pública de Supabase (clave anónima) no puede leer ni escribir estas tablas.
    for (const t of ["kv", "ev", "eq", "acciones", "bloqueo", "lab"]) await s.unsafe(`alter table ${t} enable row level security`);
  })().catch((e) => {
    g.__esquema = undefined;
    throw e;
  });
  return g.__esquema;
}

/** Toma el turno del motor por `segundos` (si otra vuelta lo tiene, devuelve false). Evita dos vueltas pisándose. */
export async function tomarTurno(segundos: number): Promise<boolean> {
  const s = sql();
  const r = await s`
    insert into bloqueo (nombre, hasta) values ('motor', now() + make_interval(secs => ${segundos}))
    on conflict (nombre) do update set hasta = excluded.hasta where bloqueo.hasta < now()
    returning nombre`;
  return r.length > 0;
}

export async function soltarTurno() {
  await sql()`update bloqueo set hasta = '-infinity' where nombre = 'motor'`;
}
