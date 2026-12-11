# Notas para trabajar en este proyecto

- Todo el texto visible y los comentarios van en español rioplatense. El simulador es **solo simulado**: nunca agregar claves de billetera, firmas ni órdenes reales. La cuenta de fomo (`lib/fomo.ts`) es solo lectura vía fomoapi.io y tiene que seguir así.
- Ajustes del motor: solo en `lib/config.ts`.
- El motor no tiene procesos de fondo: `vuelta()` en `lib/motor.ts` carga el estado de Supabase, trabaja y guarda con `persistir()`. Todo lo que tenga que sobrevivir entre vueltas va en `EstadoMotor` (kv 's') o en `Runtime` (kv 'rt'). Nada de variables en memoria ni `setInterval` en el servidor.
- Los eventos (`ev()`) y los puntos del gráfico se acumulan en memoria y se escriben juntos en `persistir()`. `guardar()` quedó vacío a propósito (herencia del Python).
- Los pedidos del panel van a la tabla `acciones` y se aplican dentro del turno del motor (`tomarTurno`), para que una vuelta no pise una pausa.
- Las horas del negocio (horario cerrado, freno del día, CSV) usan `ZONA` de `lib/config.ts`, no la hora del servidor (Vercel está en UTC).
- Una vuelta tiene que terminar en menos de 60 s (`maxDuration` en `app/api/tick/route.ts`).
- Antes de terminar un cambio: `npm run typecheck` y `npm run build`.
