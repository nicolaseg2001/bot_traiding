# Revisión final

25/12/2026. Todo es simulado; este proyecto no maneja plata real por regla (`CLAUDE.md`).

## Punto de partida

En 15 días el libro hizo 12 operaciones y pasó de $100 a $97,55 (fuente: Supabase, 25/12/2026 19:41 UTC). Son muy pocas para concluir algo, pero la cuenta de costos ya muestra un problema:

| Compra | Pierde si toca el stop de -5% | Gana si llega justo a la toma y retrocede | Acierto necesario para empatar |
|---|---|---|---|
| $1 (mercado nervioso) | -10,8% | +0,4% | 96% |
| $2 (tamaño normal) | -8,8% | +2,5% | 78% |

Cálculo con los costos supuestos de `lib/config.ts` (1% por lado y $0,02 por orden) y un pozo de $40.000. Si el precio sigue subiendo después de la toma, gana más. Si salta de largo el stop, pierde más: MM cerró en -59,7%.

## Preguntas antes de confiar

- **¿Cada agente hace una sola cosa?** Sí. El Escudo revisa toda compra y el Laboratorio no toca el saldo.
- **¿Los cambios de régimen tuvieron sentido en caídas pasadas?** En parte. En Terra marcó "nervioso" desde el primer día y "caída libre" con la caída en marcha. En FTX, agosto de 2024 y octubre de 2025 avisó cuando ya había empezado. Reacciona, no predice.
- **¿Puede hacer una operación sin aprobación?** Con plata real no, porque no existe esa función. En la simulación compra solo cuando una jugada aprobó el examen.
- **¿Le ganó a la referencia en cada período?** No. El régimen aplicado a SOL le ganó a tener SOL en 2 de 8 períodos, aunque cayó menos en 7 de 8 (`examen-regimen.md`). Las jugadas de memecoins todavía no tienen pruebas.

## Pruebas de estrés

`npm run pruebas`: 16 de 16.

| Falla | Qué pasa | Qué se corrigió |
|---|---|---|
| Caída repentina | Vende al precio que hay, no al del stop | Nada: es el riesgo real y lo limita el tamaño |
| Orden duplicada | El Escudo bloquea la segunda | Ahora queda contada |
| Stop salteado por motor parado | Vende al volver, con la pérdida real | Nada |
| Precio viejo | No compra | Nuevo límite de 30 s |
| Fuente que no contesta | Conserva la posición y avisa | Sin datos del mercado por 1 h ya no compra; antes compraba a tamaño normal |
| Zona horaria | Usa Buenos Aires | El día nuevo se registra en cada vuelta, haya compras o no |
| Venta parcial | Vende la mitad una vez y la caja cuadra | No se simulan órdenes a medio llenar |

## Por qué esto puede fallar

| Riesgo | Qué hacer |
|---|---|
| Ninguna jugada aprueba nunca. Es un resultado posible y probable | Aceptarlo: el examen evitó perder plata. Probar una jugada nueva, no bajar los requisitos |
| Los costos supuestos son más bajos que los reales | Compararlos con operaciones reales de la cuenta fomo antes de creer una ganancia |
| Entre dos lecturas (20 s) una memecoin puede perder todo | Mantener el tamaño en 2% o menos |
| Las 100 pruebas caen todas en el mismo clima de mercado | Por eso pide 30 pruebas en el régimen actual; igual conviene esperar varias semanas |
| Probar muchas jugadas hasta que una apruebe por azar | Pocas jugadas a la vez, cada una con un motivo escrito |
| `rapida` pide impulso, que apareció cerca de una vez por día | Su examen puede tardar meses; `amplia` y `paciente` juntan pruebas más rápido |
| Fallan las fuentes gratuitas o Supabase | El panel avisa si el motor no corre; el turno noche lo revisa |
