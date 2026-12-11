// Conexión a Postgres (Supabase). La URL va en la variable DATABASE_URL.
import "server-only";
import postgres from "postgres";

const g = globalThis as unknown as { __sql?: postgres.Sql; __esquema?: Promise<void> };

/** Un solo cliente por proceso. prepare:false porque el pooler de Supabase (puerto 6543) no admite sentencias preparadas. */
export function sql(): postgres.Sql {
  if (!g.__sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Falta DATABASE_URL: copiá .env.example a .env.local y poné la conexión de Supabase");
    g.__sql = postgres(url, { prepare: false, max: 3, idle_timeout: 20, connect_timeout: 15, onnotice: () => {} });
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
    // Sin políticas: la API pública de Supabase (clave anónima) no puede leer ni escribir estas tablas.
    for (const t of ["kv", "ev", "eq", "acciones", "bloqueo"]) await s.unsafe(`alter table ${t} enable row level security`);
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
