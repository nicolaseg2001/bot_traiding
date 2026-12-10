# bot_traiding — Mesa de agentes (simulado)

Simulador de trading de memecoins (Solana y redes tipo Ethereum). **Solo simulado**: no pide claves, no usa billetera y no envía órdenes.

Hecho con **Next.js 16 + TypeScript**. El motor corre dentro del servidor de Node y guarda todo en `simulador.db` (SQLite), con el mismo formato que la versión anterior en Python, así que el historial se conserva.

## Cómo se usa

- **Windows:** doble clic en `INICIAR_WINDOWS.bat`
- **Mac:** doble clic en `INICIAR_MAC.command`

Se abre el panel en http://localhost:8777. Hace falta [Node.js](https://nodejs.org) 22.13 o más nuevo.

### Siempre abierto (Windows)

Doble clic en `DEJAR_SIEMPRE_ABIERTO.bat` (una sola vez): el simulador queda corriendo en segundo plano, sin ventana, arranca solo al iniciar sesión y se reinicia si se cae. Lo que imprime queda en `simulador.log`. Para sacarlo: `QUITAR_SIEMPRE_ABIERTO.bat`.

Si cambiás algo en `lib/config.ts`, volvé a abrir `DEJAR_SIEMPRE_ABIERTO.bat` para que tome los cambios.

A mano:

```bash
npm install
npm run dev     # desarrollo, recarga al guardar
npm run build && npm start   # uso normal
```

## Dónde está cada cosa

| Archivo | Qué hace |
|---|---|
| `lib/config.ts` | **Todos los ajustes**: capital, tamaño de posición, stops, reglas, redes |
| `lib/api.ts` | Lectura de datos públicos (DexScreener, GeckoTerminal, RugCheck, GoPlus, CoinGecko) |
| `lib/agentes.ts` | Reglas de cada agente (FINDER, AUDITOR, JUDGE) y cálculo de ventas |
| `lib/motor.ts` | Motor: escaneo cada 20 s, guardia de posiciones cada 5 s, compras, ventas y cuadre |
| `app/api`, `app/accion`, `app/datos.csv` | Rutas: estado para el panel, pausar/cerrar y exportar CSV |
| `components/` | Panel en React |
| `python_original/` | Versión anterior en Python (referencia) |

Variables opcionales: `SIMULADOR_DB` (ruta a otra base) y `PORT` (si cambiás el puerto, pasalo también a `next start -p`).
