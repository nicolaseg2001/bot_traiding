# Notas para trabajar en este proyecto

- Todo el texto visible y los comentarios van en español rioplatense. El simulador es **solo simulado**: nunca agregar claves de billetera, firmas ni órdenes reales. La cuenta de fomo (`lib/fomo.ts`) es solo lectura vía fomoapi.io y tiene que seguir así.
- Ajustes del motor: solo en `lib/config.ts`.
- El motor no tiene procesos de fondo: `vuelta()` en `lib/motor.ts` carga el estado de Supabase, trabaja y guarda con `persistir()`. Todo lo que tenga que sobrevivir entre vueltas va en `EstadoMotor` (kv 's') o en `Runtime` (kv 'rt'). Nada de variables en memoria ni `setInterval` en el servidor.
- Los eventos (`ev()`) y los puntos del gráfico se acumulan en memoria y se escriben juntos en `persistir()`. `guardar()` quedó vacío a propósito (herencia del Python).
- Los pedidos del panel van a la tabla `acciones` y se aplican dentro del turno del motor (`tomarTurno`), para que una vuelta no pise una pausa.
- Las horas del negocio (horario cerrado, freno del día, CSV) usan `ZONA` de `lib/config.ts`, no la hora del servidor (Vercel está en UTC).
- Una vuelta tiene que terminar en menos de 60 s (`maxDuration` en `app/api/tick/route.ts`).
- El libro solo compra con una jugada que aprobó el examen (`EXAMEN_OBLIGATORIO`). No bajar los requisitos `EXAMEN_*` ni los límites del Escudo (`FRENO_DIA` 3%, `FRENO_TOTAL` 15%) para que "ande": solo si el dueño lo pide.
- El libro invierte hasta el 90% en 15 monedas (6% cada una) y guarda el 10% (`RESERVA_PCT`), por pedido del dueño (30/12/2026). Cambiar el tamaño reinicia los exámenes.
- Toda compra pasa por `escudo()` (`lib/escudo.ts`). Entrar y salir se calcula en `lib/posicion.ts`, que comparten el libro y el laboratorio: no duplicar esa lógica.
- El laboratorio (kv 'lab' y tabla `lab`) no toca el saldo. Cambiar un número de una jugada en `JUGADAS` reinicia su examen, a propósito. Si se cambia la lógica de entrada, de salida o de costos sin cambiar un número, hay que agregar un número de versión a `firma()`.
- No inventar precios, resultados ni ganancias; toda estimación se marca como supuesto.
- `lib/config.ts`, `lib/regimen.ts`, `lib/escudo.ts`, `lib/posicion.ts` y `lib/laboratorio.ts` son funciones puras: sin red ni base de datos.
- Los agentes de `.claude/agents/` leen e informan; no cambian archivos ni operan.
- Antes de terminar un cambio: `npm run pruebas`, `npm run typecheck` y `npm run build`.
