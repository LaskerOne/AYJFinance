# Auditoría de AYJFinance (Cuentas de Dos) — 2026-11-19

**Puntaje global: 6,8 / 10** — Sólido y con una puerta de calidad real; el README
lo vende por debajo de lo que es, y la regla de arquitectura que más presume es la
que más se incumple.

Foco: portafolio público (documentación 30 %, pruebas y CI 30 %, seguridad 20 %,
arquitectura 20 %). Rama auditada: `v2`.

## Lo primero que haría
1. **Poner el README al día** (S): migraciones 0001–0018, quitar "pruebas" de
   pendientes, cifras y funcionalidades reales, insignia del CI. Es lo primero que
   lee un visitante, y hoy siguiéndolo **la app no arranca** (DO-2).
2. **Sacar de las Pages las fórmulas con criterio de negocio** (M): empezar por el
   resumen del mes de Movimientos y un único `valorFuturo` en `lib`, con pruebas.
   La copia de `oraculo.ts` divide por cero con tasa 0 (AR-1, AR-2).
3. **Dependencias al día y vigiladas** (M): subir vitest, vite y react-router-dom
   en una rama, y agregar `npm audit` y Dependabot al CI. Hoy `npm audit` muestra
   "2 critical" a quien lo corra (SE-1, PC-4).

## Puntaje por dimensión
| Dimensión | Puntaje | Peso | En una frase |
|---|---|---|---|
| Pruebas y CI | 6,5 | 30 % | CI completo y verde con 103 pruebas, pero 13 de 18 módulos de cálculo sin prueba directa |
| Seguridad y secretos | 8,0 | 20 % | Sin secretos, RLS en todas las tablas y CI con mínimo privilegio; dependencias con advisories |
| Arquitectura y capas | 6,5 | 20 % | `lib` es puro de verdad; las Pages calculan lo que la regla dice que no deben |
| Documentación y decisiones | 6,5 | 30 % | CLAUDE.md e historial excelentes; README desactualizado, sin licencia ni capturas |

Ajustes sobre lo sugerido por los auditores: pruebas y CI baja de 7 a 6,5 porque
PC-1 (alta) quedó confirmado; arquitectura sube de 6 a 6,5 porque el verificador
bajó AR-3 a baja; documentación sube de 6 a 6,5 porque DO-8 fue falso positivo y
DO-1 y DO-6 bajaron de severidad.

## Fortalezas
- **`src/lib` es cálculo puro de verdad**: ningún archivo importa React, servicios,
  contextos ni Supabase — Grep de esos imports en `src/lib` sin coincidencias.
- **CI con criterio**: typecheck, lint, pruebas y build en cada push y PR, con
  `permissions: contents: read`, `concurrency` y `timeout-minutes` —
  `.github/workflows/calidad.yml`.
- **103 pruebas que pasan y apuntan a lo que importa**, con fecha inyectada y
  pruebas de invariantes — `npm test`; `src/lib/calculos.test.ts:92`,
  `src/lib/deudas.test.ts:95`, `src/lib/oraculo.test.ts:51`.
- **Sin secretos versionados**; `.env*` ignorado; `service_role` solo en el
  servidor — `git ls-files | grep .env` → solo `.env.example`.
- **RLS en todas las tablas** con política común `es_miembro(hogar_id)`; funciones
  `SECURITY DEFINER` con `search_path` fijo y permisos revocados —
  `supabase/migrations/0001_esquema.sql:212-310`, `0013_cierre_automatico.sql:150-212`.
- **La Edge Function falla cerrado** si no hay secreto de cron —
  `supabase/functions/alertas/index.ts:334-335`.
- **Historial legible**: 0 de 71 commits con "fix/wip/cambios" — `git log --oneline`.
- **Comentarios que explican el porqué** — `src/services/supabase.ts:3-9`,
  `src/lib/calculos.ts:15-19`.
- **Verificación local automática**: hook Stop que corre lint y pruebas —
  `.claude/hooks/verificar.mjs`.

## Hallazgos confirmados

### Altos

#### DO-2 · El README manda correr solo 2 de 18 migraciones
- **Evidencia:** `README.md:16-19` lista `0001_esquema.sql` y `0002_funciones.sql`;
  `supabase/migrations/` tiene 0001 a 0018.
- **Por qué importa:** siguiendo el README faltan tablas que `HogarContext` carga
  (`activos`, `pendientes_mes`…) y la app falla. Nadie externo llega a verla funcionar.
- **Acción:** "ejecuta en orden todos los archivos de `supabase/migrations/`", o
  `supabase db push`; enlazar `supabase/functions/alertas/LEEME.md` para 0013/0014. (S)

#### AR-1 · Fórmulas financieras dentro de componentes, contra la regla de CLAUDE.md
- **Evidencia:** `src/Pages/Movimientos/Movimientos.tsx:109-165` (totales del mes,
  presupuesto vs ejecutado, acumulado diario); `src/Pages/Ruta/components/Lecciones.tsx:31-35,152`;
  también `Metas.tsx:19-31`, `Patrimonio/components/Futuro.tsx:42-45`,
  `Proyeccion.tsx:32-35`, `Habitos.tsx`.
- **Por qué importa:** son cálculos sin pruebas y no reutilizables, y contradicen la
  regla que el propio repo declara central: un `grep` lo muestra en un minuto.
- **Acción:** extraer primero `resumenDelMes(movimientos, gastos)` a `lib` con su
  hook y su prueba; luego Lecciones. Las sumas triviales pueden quedarse. (M)

#### PC-1 · 13 de 18 módulos de cálculo sin prueba directa
- **Evidencia:** solo hay `*.test.ts` para calculos, deudas, formato, liquidacion y
  oraculo; sin prueba: credito, patrimonio, proyeccion, salud, quincenas, abonos,
  habitos, fijos, categorizar, contable, sugerencias, preguntas, carta.
- **Por qué importa:** crédito, patrimonio y proyección son lo más visible de la app;
  `contable.ts:28` y `fijos.ts:37` hacen aritmética de fin de mes, terreno clásico
  de bugs de calendario.
- **Acción:** pruebas por módulo empezando por contable, fijos, quincenas,
  patrimonio, credito y proyeccion, con febrero, bisiesto, cambio de año y montos 0. (L)

### Medios

#### AR-2 · `valorFuturo` duplicada, y las copias ya divergieron
- **Evidencia:** `src/lib/oraculo.ts:116` y `src/Pages/Ruta/components/Lecciones.tsx:31`.
  La de Lecciones protege `i === 0`; la de oraculo no, y con tasa 0 divide por cero.
- **Por qué importa:** es exactamente el riesgo de duplicar fórmulas, ya materializado.
- **Acción:** una sola `valorFuturo` exportada desde `lib` (con el caso `i === 0`) y
  una prueba que lo cubra. (S)

#### SE-1 · `npm audit`: 9 vulnerabilidades (2 críticas, 2 altas, 5 moderadas)
- **Evidencia:** `npm audit --json`. Críticas: vitest, tinypool; altas: vite,
  source-map-js. La única que llega al navegador es react-router-dom (moderada,
  open redirect).
- **Por qué importa:** casi todo es de desarrollo, pero quien corra `npm audit` ve
  "2 critical" antes de leer nada más.
- **Acción:** subir vitest, vite y react-router-dom en una rama aparte; verificar con
  `npm test` y `npm run build`. Relacionado con PC-4. (M)

#### PC-4 · Sin vigilancia automática de dependencias
- **Evidencia:** no hay `dependabot`, `renovate` ni `codeql` en `.github`; ningún
  workflow corre `npm audit`.
- **Acción:** `.github/dependabot.yml` (npm y github-actions, semanal) y un paso
  `npm audit --omit=dev --audit-level=high` en `calidad.yml`. (S)

#### PC-2 · Sin cobertura medida
- **Evidencia:** sin `@vitest/coverage-*`, sin script de cobertura, sin `test` en
  `vite.config.ts`.
- **Acción:** `@vitest/coverage-v8`, script `test:cov` y umbral en CI para `src/lib/**`. (S)

#### PC-3 · Nada verifica automáticamente las políticas RLS
- **Evidencia:** no hay pruebas fuera de `src/lib`; 18 migraciones sin verificación.
- **Por qué importa:** el aislamiento entre hogares —lo más sensible— depende solo
  de revisión manual; un cambio de esquema sin política pasaría el CI en verde.
- **Acción:** una prueba contra Supabase local (`supabase start`) que confirme que un
  usuario de otro hogar no lee filas. (L)

#### AR-4 · Pages muy grandes que mezclan formulario, estado y cálculo
- **Evidencia:** Movimientos.tsx 608 líneas, Deudas.tsx 497, Presupuesto.tsx 496,
  Ajustes.tsx 446, FijosDelMes.tsx 430, Historico.tsx 403.
- **Acción:** después de AR-1, partir Movimientos en subcomponentes de su carpeta. (M)

#### DO-1 · El README presenta las pruebas como pendientes (incluye PC-6, parte README)
- **Evidencia:** `README.md:189-190` ("lugar natural para empezar con Vitest"); existen
  5 archivos de prueba, scripts `test`/`lint` y `calidad.yml`; sin insignia de CI.
- **Acción:** quitarlo de pendientes, documentar `npm test` y `npm run lint`, añadir
  la insignia del workflow Calidad. (S)

#### DO-3 · Cifras y alcance del README desactualizados
- **Evidencia:** `README.md:156` "siete tablas" vs 10 en `HogarContext.tsx:35-46`
  (CLAUDE.md dice "nueve"); `README.md:183-187` da por no construidos recordatorios y
  cierre automático, que existen.
- **Acción:** evitar el número, actualizar pendientes y listar las funcionalidades
  reales (oráculo, quincenas, crédito, patrimonio, alertas). (S)

#### DO-4 · Sin licencia ni contacto
- **Evidencia:** no hay `LICENSE*` ni `CONTRIBUTING*`; README sin autor ni estado.
- **Acción:** `LICENSE` (MIT) y una sección "Autor y estado" al final del README. (S)

#### DO-5 · Sin capturas ni demo
- **Evidencia:** ninguna imagen versionada; el README no muestra la app.
- **Por qué importa:** nadie va a montar Supabase para ver la app; los gráficos SVG
  hechos a mano no se ven.
- **Acción:** 2–3 capturas o un GIF en `docs/` al inicio del README. (M)

### Bajos
- **PC-5 · Acciones por tag y runtime sin declarar** (incluye SE-4): `calidad.yml:38,40`
  `@v4`; sin `engines` ni `.nvmrc`. → fijar por SHA, `.nvmrc` con 22 y
  `node-version-file`. (S)
- **PC-6 · CI no usa el build canónico**: `calidad.yml` corre `npx vite build`, y su
  comentario dice que repite el typecheck, lo que no es cierto. → `npm run build`
  o corregir el comentario. (S)
- **PC-7 · Invariantes solo con ejemplos fijos** *(ajustado en la síntesis)*: hay
  invariantes, pero sin pruebas basadas en propiedades. → fast-check para 3–4
  invariantes (decisión de dependencia, según CLAUDE.md). (M)
- **SE-2 · Sin cabeceras de seguridad**: `vercel.json` sin `headers`. → CSP,
  `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`. (S)
- **SE-3 · Secreto de cron comparado con `!==`**: `alertas/index.ts:335`. → comparación
  de tiempo constante. (S)
- **AR-3 · `oraculo.ts` de 915 líneas** *(ajustado de media)*: es un agregador
  declarado y con pruebas; partirlo por familias cuando crezca. (M)
- **AR-5 · Doble entrada a Supabase**: `HogarContext.tsx:361` hace
  `supabase.from("hogares").update` sin pasar por `hogar.service.ts`. → moverlo. (S)
- **DO-6 · Sin diagrama ni ADRs** *(ajustado de media)*: el README ya trae "tres
  decisiones" (líneas 131-160). → un diagrama Mermaid en `docs/arquitectura.md`. (M)
- **DO-7 · CLAUDE.md no enlazado y nombre doble**: el README no menciona CLAUDE.md;
  remoto AYJFinance vs "Cuentas de Dos". → enlazarlo y aclarar el nombre. (S)

## Plan de acción
| # | Acción | Hallazgos | Esfuerzo | Impacto |
|---|---|---|---|---|
| 1 | README al día: migraciones, pruebas, cifras, funcionalidades, insignia | DO-2, DO-1, DO-3 | S | Alto |
| 2 | Licencia, autor y estado | DO-4 | S | Medio |
| 3 | Un solo `valorFuturo` en `lib`, con `i === 0` y prueba | AR-2 | S | Medio |
| 4 | Dependabot y `npm audit` en CI; `.nvmrc`; acciones por SHA | PC-4, PC-5 | S | Medio |
| 5 | Subir vitest, vite y react-router-dom | SE-1 | M | Medio |
| 6 | Extraer `resumenDelMes` y demás fórmulas de Pages a `lib` con pruebas | AR-1, AR-4 | M | Alto |
| 7 | Cobertura medida con umbral en CI | PC-2 | S | Medio |
| 8 | Pruebas de contable, fijos, quincenas, patrimonio, credito, proyeccion | PC-1 | L | Alto |
| 9 | Capturas o GIF en el README | DO-5 | M | Alto para portafolio |
| 10 | Cabeceras de seguridad en `vercel.json` | SE-2 | S | Bajo |
| 11 | Prueba de RLS contra Supabase local | PC-3 | L | Alto |

## Descartados por el verificador
| ID | Título | Por qué se descartó |
|---|---|---|
| DO-8 | `oraculo.ts` sin cabecera de propósito | Tiene un JSDoc "El oráculo: el analista de la casa" en las líneas 28-39 que explica qué lee y qué devuelve. |

Unificados como duplicados: SE-4 → PC-5; la parte de README de PC-6 → DO-1.

## Qué no cubrió esta auditoría
- **Estado real de la base desplegada**: que las migraciones estén aplicadas y no
  haya tablas sin política creadas desde el panel. → `select * from pg_policies` o el
  asesor de seguridad de Supabase.
- **Funciones RPC `aprender_regla` y `sembrar_ejemplo`**: no se comprobó si verifican
  la pertenencia al hogar.
- **Política `hogares_update`**: no se comprobó si impide cambiar `creado_por`.
- **Parser CSV y cuerpo del correo de alertas**: no se revisaron límites ni escape.
- **Configuración de Auth en Supabase** (URLs de redirección, registro abierto) y
  **cabeceras servidas por Vercel**: viven fuera del repo.
- **Historial completo de secretos**: se buscaron patrones acotados, no todo el
  historial ni todas las ramas.
- **`npm run build` y `typecheck`** no los corrieron los auditores; sí el CI (Calidad #3 en verde).
