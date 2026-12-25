-- Tablas del simulador. El motor las crea solo la primera vez; este archivo queda como referencia
-- (y lo usa `npm run migrar`). Se puede pegar en el SQL Editor de Supabase.

create table if not exists kv (k text primary key, v jsonb not null);          -- 's' = estado completo, 'rt' = datos entre vueltas
create table if not exists ev (id bigserial primary key, t double precision not null, tipo text, sim text, agente text, txt text); -- registro de decisiones
create table if not exists eq (id bigserial primary key, t double precision not null, v double precision, sol double precision);  -- evolución del saldo
create index if not exists eq_t on eq (t);
create table if not exists acciones (id bigserial primary key, a text not null, mint text, creada timestamptz default now()); -- pedidos del panel
create table if not exists bloqueo (nombre text primary key, hasta timestamptz not null);   -- evita dos vueltas a la vez
create table if not exists lab (id bigserial primary key, t0 double precision not null, t1 double precision not null, jugada text not null, firma text not null, regimen text not null, mint text, sim text, usd double precision, pct double precision not null, sol0 double precision, sol1 double precision, motivo text); -- pruebas cerradas del laboratorio
create index if not exists lab_firma on lab (firma, t1);

-- El panel y el motor entran con la conexión directa (DATABASE_URL), no con la API pública de Supabase:
-- se activa RLS sin políticas para que nadie pueda leer ni escribir estas tablas con la clave anónima.
alter table kv enable row level security;
alter table ev enable row level security;
alter table eq enable row level security;
alter table acciones enable row level security;
alter table bloqueo enable row level security;
alter table lab enable row level security;
