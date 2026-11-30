# Cuentas de Dos

[![Calidad](https://github.com/LaskerOne/AYJFinance/actions/workflows/calidad.yml/badge.svg)](https://github.com/LaskerOne/AYJFinance/actions/workflows/calidad.yml)

Tablero de finanzas para una pareja: presupuesto, movimientos reales, deudas,
metas, crédito, patrimonio e histórico, sincronizado en vivo entre los dos.

> El repositorio se llama **AYJFinance**; la aplicación, **Cuentas de Dos**.

- **Frontend:** React 18 + TypeScript + Vite, sin librerías de UI ni de gráficos.
- **Backend:** Supabase (Postgres + Auth + Realtime). No hay servidor propio que mantener.
- **Hosting:** cualquier host estático. Las instrucciones de abajo son para Vercel.
- **Calidad:** pruebas con Vitest sobre el motor financiero, ESLint y un CI que
  verifica tipos, lint, pruebas y build en cada PR.

## Qué hace

| Pantalla | Para qué |
|---|---|
| **Resumen** | El mes de un vistazo: lo que queda libre, el gasto acumulado contra el presupuesto, el bote común y su reparto, y la salud financiera. |
| **Movimientos** | Lo que de verdad entró y salió, semana a semana; los pagos fijos del mes con un clic y la liquidación del bote común. |
| **Importar** | Carga el extracto del banco en CSV y aprende de cada categoría que corrijan. |
| **Presupuesto** | Ingresos y gastos por persona, con frecuencia (mensual, anual…) y mes de pago. |
| **Hábitos** | Gastos hormiga y pagos que se repiten solos. |
| **Deudas** y **Crédito** | Plan de pago avalancha o bola de nieve, y un laboratorio para traducir tasas, abonar a capital o comprar cartera. |
| **Metas** y **Patrimonio** | Ahorro con objetivo, colchón de emergencia y lo que rinde cada activo. |
| **Proyección** | Los próximos doce meses con la caja real: primas, pagos anuales y fin de cada deuda. |
| **Histórico** | Cierres mensuales y la tendencia larga. |
| **Sugerencias** | El oráculo: consejos calculados con sus propias cifras, que se resuelven ahí mismo. |
| **Reunión** y **Ruta** | La reunión de plata del mes, guiada, y una ruta de madurez financiera por niveles. |
| **Ajustes** | Quién entra al hogar, reglas de categoría y alertas por correo. |

---

## 1. Crear el proyecto en Supabase

1. Entra a [supabase.com](https://supabase.com) y crea un proyecto gratuito.
   Elige la región más cercana (para Colombia, `us-east-1`).
2. Activa **Integrations → Cron** en el panel: la migración 0013 programa el
   cierre automático del mes con `pg_cron` y falla sin él.
3. Abre **SQL Editor → New query** y ejecuta **todos** los archivos de
   `supabase/migrations/`, uno por uno y en orden de número (`0001`, `0002`…),
   **salvo la `0014`**. Cada migración supone las anteriores: si te saltas una,
   faltan tablas que la app carga al abrir y la pantalla queda en error.
   - `0001_esquema.sql` crea las tablas, las políticas RLS y el tiempo real;
     `0002_funciones.sql`, el sembrado de ejemplo y el aprendizaje de reglas.
     Las demás agregan lo que la app fue sumando; cada archivo explica qué hace
     en su encabezado.
   - La `0014` programa las alertas por correo y necesita antes la función
     `alertas` desplegada. Es opcional: ver [Alertas por correo](#alertas-por-correo-opcional).
4. Ve a **Project Settings → API** y copia:
   - `Project URL`
   - `anon public` key

> La clave `anon` es pública por diseño y no da acceso a nada por sí sola: quien
> protege los datos son las políticas RLS de la migración 0001. **Nunca** uses
> aquí la `service_role` key.

### Configurar el enlace mágico

En **Authentication → URL Configuration**:

- `Site URL`: `http://localhost:5173` mientras desarrollas, y la URL de Vercel
  cuando despliegues.
- `Redirect URLs`: agrega ambas.

En **Authentication → Providers → Email**, deja *Enable Email provider*
encendido y *Confirm email* apagado (el enlace mágico ya confirma).

El correo de cortesía de Supabase sirve para empezar, pero está limitado a unos
pocos envíos por hora. Si les queda corto, conecten un SMTP propio en
**Project Settings → Auth → SMTP Settings** (Resend y Brevo tienen capa gratuita).

### Alertas por correo (opcional)

Una Edge Function revisa cada día cada hogar y avisa por correo de cuotas que
vencen, pagos anuales que se acercan, categorías que se pasan del presupuesto y
la reunión del mes. Cada persona las activa en **Ajustes**. La instalación
(desplegar la función, sus secretos y la migración `0014`) está paso a paso en
[`supabase/functions/alertas/LEEME.md`](supabase/functions/alertas/LEEME.md).

---

## 2. Correr en local

```bash
npm install
cp .env.example .env    # y pega la URL y la clave anónima
npm run dev
```

Abre `http://localhost:5173`, escribe tu correo y entra con el enlace que llega.
La primera vez se crea el hogar y se siembra con un presupuesto de ejemplo que
puedes borrar fila por fila.

Otros comandos:

```bash
npm test            # pruebas del motor financiero (Vitest)
npm run lint        # ESLint
npm run build       # verifica tipos y compila a dist/
npm run typecheck   # solo la verificación de tipos
npm run preview     # sirve dist/ localmente
```

Antes de dar un cambio por terminado: `npm run lint`, `npm test` y
`npm run build`. El workflow [`calidad.yml`](.github/workflows/calidad.yml) corre
lo mismo en cada push y PR, y es el check obligatorio para fusionar en `main`.

---

## 3. Invitar a tu pareja

En **Ajustes → Quiénes entran**, escribe su correo y autoriza el acceso. Tu pareja
entra a la misma dirección, pide su enlace mágico con ese correo, y cae directo
en el hogar de los dos. Desde ese momento los cambios de uno aparecen en la
pantalla del otro sin recargar.

El acceso es total y simétrico: quien entra ve y edita todo. No hay cuentas
separadas ni información oculta entre los dos.

---

## 4. Desplegar en Vercel

1. Sube el repositorio a GitHub.
2. En [vercel.com](https://vercel.com) → **Add New → Project**, importa el repo.
   Vercel detecta Vite solo; el `vercel.json` ya trae el *rewrite* que hace falta
   para que las rutas del navegador no den 404.
3. En **Settings → Environment Variables**, agrega:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Despliega. Copia la URL final y agrégala en Supabase como `Site URL` y como
   `Redirect URL`, o el enlace mágico devolverá a localhost.

Cada `git push` vuelve a desplegar.

---

## 5. Evitar que Supabase pause el proyecto

Los proyectos del plan gratuito **se pausan tras una semana sin actividad**. No se
pierde nada, pero hay que entrar al panel y reactivarlos a mano — y un tablero de
finanzas se abre cada tanto, no a diario.

El repositorio trae `.github/workflows/mantener-despierto.yml`, que hace una
consulta mínima cada tres días y mantiene el reloj de inactividad en cero. Para
activarlo, agrega dos secretos en **Settings → Secrets and variables → Actions**:

| Secreto | Valor |
|---|---|
| `SUPABASE_URL` | `https://xxxxxxxx.supabase.co` |
| `SUPABASE_ANON_KEY` | la clave anónima del proyecto |

Son los mismos dos valores del `.env`. Con la CLI de GitHub:

```bash
gh secret set SUPABASE_URL
gh secret set SUPABASE_ANON_KEY
```

Puedes probarlo sin esperar tres días: pestaña **Actions → Mantener Supabase
despierto → Run workflow**.

Dos advertencias sobre los cron de GitHub Actions, para que no te tomen por
sorpresa:

- **Se desactivan solos** si el repositorio pasa 60 días sin commits. GitHub avisa
  por correo antes; basta un clic para reactivarlos.
- **No son puntuales.** Un cron programado puede ejecutarse con bastante retraso
  cuando la cola está congestionada. Por eso el intervalo es de tres días y no de
  seis: hay margen de sobra antes de que se cumpla la semana.

---

## 6. Cómo está organizado

```
src/
├── components/          UI transversal
│   ├── ui/              piezas genéricas (Kpi, CampoMoneda, Etiqueta…)
│   ├── charts/          gráficos en SVG, sin librerías
│   ├── layout/          marco de la aplicación
│   └── ProtectedRoute   guarda de rutas autenticadas
├── contexts/            SesionContext (auth) · HogarContext (datos + realtime)
├── hooks/               unen el contexto con lib (useFinanzas, useOraculo…)
├── lib/                 cálculo puro, cada módulo con su .test.ts al lado
├── models/              tipos de dominio, espejo del esquema SQL
├── Pages/[Modulo]/      una carpeta por sección, con components/ propio
├── pruebas/             fábricas de filas para las pruebas
├── services/            Supabase, hogar, colecciones, lectura de CSV, tasa USD
└── styles/              tokens.css (sistema de diseño) + global.css
supabase/
├── migrations/          esquema, RLS y funciones: la fuente de verdad
└── functions/alertas/   Edge Function de las alertas por correo
```

[`CLAUDE.md`](CLAUDE.md) explica la arquitectura capa por capa y las
convenciones del proyecto; lo leen tanto las personas como Claude Code.

Tres decisiones que vale la pena conocer antes de tocar el código:

**El cálculo está separado de la pantalla.** Todo el motor financiero vive en
`src/lib/` como funciones puras: mismos datos, mismo resultado, sin tocar el
DOM ni la red, y sin leer la fecha del sistema (se pasa como argumento). Por eso
se prueba sin montar React. Ninguna fórmula se escribe dentro de un componente.

**Un solo canal de tiempo real.** `HogarContext` abre un canal de Supabase y
escucha todas las tablas del hogar filtradas por `hogar_id`. Las escrituras pintan primero
en pantalla y después confirman contra el servidor, así que la interfaz nunca
espera al servidor para responder.

**El color nace en `tokens.css`.** Ningún componente escribe un hex. La paleta
está verificada para daltonismo (separación CVD ΔE ≥ 8 entre colores vecinos) y
contraste (≥ 3:1 contra el fondo), en tema claro y oscuro por separado. Si vas a
cambiar colores, cámbialos ahí y vuelve a verificar.

---

## 7. Seguridad

Todas las tablas tienen *Row Level Security* activo y la misma regla: solo ve y
escribe quien es miembro del hogar, comprobado con la función `es_miembro()`.
Sin sesión válida no se lee ni una fila, aunque alguien tenga la URL y la clave
anónima.

La función es `SECURITY DEFINER` a propósito: sin eso, la política de la tabla
`miembros` se consultaría a sí misma y Postgres entraría en recursión infinita.

---

## 8. Qué falta por hacer

- **Adjuntar soportes.** Supabase Storage permitiría colgarle una foto del recibo
  a cada movimiento.
- **Más pruebas.** Varios módulos de `src/lib/` todavía no tienen; la lista de
  los que sí está en [`CLAUDE.md`](CLAUDE.md#pruebas).
- **Fórmulas que siguen en pantallas.** Metas, Patrimonio, Proyección y Hábitos
  calculan algunas cifras dentro del componente; deben pasar a `src/lib/`.
- **Capturas.** Este README todavía no muestra la app.

---

## Autor y estado

Hecho por [Jose Angel](https://github.com/LaskerOne). En uso por una
pareja; se desarrolla en la rama `v2` y llega a `main` por PR.
