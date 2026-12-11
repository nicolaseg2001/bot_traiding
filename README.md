# bot_traiding — Mesa de agentes (simulado)

Simulador de trading de memecoins (Solana y redes tipo Ethereum). **Solo simulado**: no pide claves, no usa billetera y no envía órdenes.

- **App:** Next.js 16 + TypeScript, publicada en **Vercel**.
- **Datos:** Postgres en **Supabase**.
- **Motor:** corre por "vueltas". Supabase (`pg_cron` + `pg_net`) llama a `/api/tick` cada 20 s; cada vuelta carga el estado, escanea, vigila las posiciones abiertas y guarda.
- **Panel:** protegido con contraseña (`PANEL_CLAVE`).
- **Mi cuenta fomo** (opcional): el panel puede mostrar tu cuenta real de fomo.family en **solo lectura** (tenencias, posiciones y resultado) a través de [fomoapi.io](https://fomoapi.io). No usa tu contraseña ni tu billetera y no compra ni vende.

## Puesta en marcha (una sola vez)

1. **Supabase:** crear un proyecto. En *Project Settings → Database → Connection string → Transaction pooler* copiar la URL (puerto 6543).
2. **Variables:** copiar `.env.example` a `.env.local` y completar `DATABASE_URL`, `PANEL_CLAVE` y `CRON_SECRET`.
3. **Historial anterior** (opcional): `npm run migrar` copia `simulador.db` a Supabase.
4. **Vercel:** *Add New → Project →* importar el repo de GitHub. En *Environment Variables* cargar las mismas tres variables. Deploy.
5. **Encender el motor:** `npm run cron -- https://TU-PROYECTO.vercel.app`

6. **Cuenta fomo** (opcional): sacar la clave gratis en fomoapi.io/dashboard y cargar en Vercel `FOMOAPI_KEY` y `FOMO_USUARIO` (sin @). Las tenencias se leen cada 60 min y las operaciones cada 240 min (`FOMO_*` en `lib/config.ts`), para no pasarse de los 250.000 créditos gratis por mes.

Desde ahí, cada `git push` a `main` se publica solo.

## Desarrollar en tu PC

```bash
npm install
npm run dev      # panel en http://localhost:8777 (usa la base de .env.local)
npm run motor    # en otra terminal: hace correr el motor cada 20 s contra tu npm run dev
```

Ojo: `.env.local` apunta a la misma base que producción. El motor de tu PC y el de Vercel se turnan (nunca corren a la vez), pero las compras simuladas son las mismas. Para probar sin tocar los datos reales, usá otro proyecto de Supabase en `.env.local`.

## Dónde está cada cosa

| Archivo | Qué hace |
|---|---|
| `lib/config.ts` | **Todos los ajustes**: capital, tamaño de posición, stops, reglas, redes, zona horaria |
| `lib/agentes.ts` | Reglas de cada agente (FINDER, AUDITOR, JUDGE) y cálculo de ventas |
| `lib/motor.ts` | Motor: escaneo, guardia, compras, ventas, cuadre; `vuelta()` y `pedir()` |
| `lib/api.ts` | Datos públicos (DexScreener, GeckoTerminal, RugCheck, GoPlus, CoinGecko) |
| `lib/fomo.ts` | Lectura de la cuenta real de fomo (fomoapi.io), guardada en kv `fomo` |
| `lib/db.ts` | Conexión a Supabase, tablas y turno del motor |
| `lib/auth.ts` | Contraseña del panel y secreto del cron |
| `app/api/tick` | Una vuelta del motor (solo con `CRON_SECRET`) |
| `app/api`, `app/accion`, `app/datos.csv` | Estado para el panel, pausar/cerrar, exportar CSV |
| `app/fomo` | Botón "Actualizar ahora" de la cuenta fomo |
| `components/` | Panel en React |
| `supabase/esquema.sql` | Tablas (el motor las crea solo) |
| `scripts/` | `migrar`, `cron`, `motor` |
| `python_original/` | Versión anterior en Python (referencia) |

## Comandos

| Comando | Para qué |
|---|---|
| `npm run cron -- URL` | Supabase empieza a llamar al motor cada 20 s |
| `npm run cron -- --quitar` | Apaga el motor (el panel sigue andando) |
| `npm run migrar` | Copia `simulador.db` a Supabase (no pisa datos si ya hay) |
| `npm run typecheck` | Revisa tipos |
