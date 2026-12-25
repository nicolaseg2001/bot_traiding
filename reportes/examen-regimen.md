# Examen del Vigía (régimen de mercado)

Hecho el 2026-12-25T19:38 UTC. Lo genera `npm run examen`; no editar a mano.

- **Datos reales:** SOL-USD diario de Coinbase, 2021-06-17 a 2026-12-24 (2017 días, 0 huecos) e índice de miedo de alternative.me (1 días sin dato, se usó el anterior).
- **Costo supuesto:** 0.2% por cada dólar comprado o vendido. No hay financiación porque no hay apalancamiento.
- **Método:** se ajustan los umbrales con 365 días y se prueban en los 182 siguientes, que no vio. Después se avanza.
- **Qué no mide:** las compras de memecoins. Eso lo examina el laboratorio, hacia adelante.

## Período por período

"Ajustado" usa los umbrales elegidos en el tramo anterior; "Config" usa los que corren hoy en `lib/config.ts` (esos se fijaron conociendo el pasado, así que su columna es orientativa).

| Prueba | Umbrales (24 h / 7 días / vol.) | Ajustado | Config | Tener SOL | Caída máx. ajustado | Caída máx. config | Caída máx. SOL |
|---|---|---|---|---|---|---|---|
| 2022-07-08 a 2023-01-05 | -8 / -30 / 4 | -20.5% | -33.6% | -65.1% | -45.5% | -50.6% | -79.3% |
| 2023-01-06 a 2023-07-06 | -8 / -25 / 4 | +0.1% | +5.7% | +45.7% | -40.8% | -46.1% | -44.9% |
| 2023-07-07 a 2024-01-04 | -8 / -20 / 6 | +294.9% | +344.2% | +434.7% | -30.7% | -30.7% | -35.5% |
| 2024-01-05 a 2024-07-04 | -12 / -20 / 8 | +0.8% | +7.7% | +21.5% | -42.3% | -37.7% | -37.4% |
| 2024-07-05 a 2025-01-02 | -16 / -25 / 8 | +34.7% | +38.6% | +62.5% | -29.7% | -29.7% | -32.4% |
| 2025-01-03 a 2025-07-03 | -16 / -30 / 6 | -16.8% | -18.3% | -26.9% | -44.7% | -45.6% | -59.8% |
| 2025-07-04 a 2026-01-01 | -8 / -30 / 6 | -20.4% | -18.3% | -17.0% | -48.4% | -48.3% | -51.7% |
| 2026-01-02 a 2026-07-02 | -16 / -25 / 6 | -37.6% | -37.6% | -36.5% | -50.6% | -50.6% | -57.6% |
| **Todo junto** | | **+76.3%** | **+94.1%** | **+106.5%** | | | |

- Ajustado: le ganó a SOL en 2 de 8 períodos y cayó menos en 7 de 8.
- Config: le ganó a SOL en 2 de 8 y cayó menos en 6 de 8.
- **Veredicto: NO le gana a tener SOL en todos los períodos. Sirve como freno de riesgo si redujo la caída, no como fuente de ganancia.**

## ¿Qué pasó el día siguiente a cada etiqueta? (umbrales de config)

| Régimen | Días | SOL al día siguiente (promedio) | Variación típica | Peor día |
|---|---|---|---|---|
| calma | 443 | 0.56% | 4.9% | -13.4% |
| lateral | 592 | -0.07% | 3.9% | -14.6% |
| nervioso | 923 | 0.05% | 5.2% | -20.5% |
| caída libre | 38 | 1.12% | 12.1% | -42.6% |

## En las caídas conocidas (umbrales de config)

| Caída | SOL en esos días | Qué dijo el Vigía al cierre |
|---|---|---|
| Terra/LUNA | -42.2% | 05-05 nervioso → 05-06 nervioso → 05-07 nervioso → 05-08 nervioso → 05-09 caída libre → 05-10 caída libre → 05-11 caída libre → 05-12 caída libre → 05-13 caída libre |
| FTX | -52.3% | 11-05 calma → 11-06 nervioso → 11-07 nervioso → 11-08 caída libre → 11-09 caída libre → 11-10 caída libre |
| Yen, agosto 2024 | -15.8% | 07-31 lateral → 08-01 lateral → 08-02 nervioso → 08-03 nervioso → 08-04 nervioso → 08-05 caída libre → 08-06 nervioso |
| Aranceles, octubre 2025 | -13.9% | 10-08 lateral → 10-09 lateral → 10-10 caída libre → 10-11 nervioso → 10-12 nervioso |
