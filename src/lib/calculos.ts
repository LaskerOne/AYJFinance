import {
  CATEGORIAS,
  CATEGORIAS_ESENCIALES,
  MULTIPLICADOR_FRECUENCIA,
  type Categoria,
  type Deuda,
  type GastoPresupuesto,
  type Ingreso,
  type Meta,
  type Movimiento,
  type Reparto,
} from "@/models/dominio";

/** Valor mensual equivalente de un ingreso, sea quincenal, anual o lo que sea. */
export function ingresoMensual(i: Pick<Ingreso, "monto" | "frecuencia">): number {
  return Number(i.monto) * (MULTIPLICADOR_FRECUENCIA[i.frecuencia] ?? 1);
}

/**
 * Valor mensual equivalente de un gasto. Un seguro semestral de 600.000
 * cuenta como 100.000 al mes: así se pueden sumar gastos de periodicidades
 * distintas sin que el usuario haga la división a mano.
 */
export function gastoMensual(g: Pick<GastoPresupuesto, "monto" | "frecuencia">): number {
  return Number(g.monto) * (MULTIPLICADOR_FRECUENCIA[g.frecuencia] ?? 1);
}

// ---- tiempo y dinero ------------------------------------------------------

/**
 * Cuánto suma aportar `aporte` cada mes durante `anios`, a una tasa efectiva
 * anual (en %). Con tasa 0 es la suma simple de los aportes: la fórmula
 * general divide por la tasa mensual, y antes la copia del oráculo no cuidaba
 * ese caso y devolvía NaN.
 */
export function valorFuturo(aporte: number, anualPct: number, anios: number): number {
  const i = Math.pow(1 + anualPct / 100, 1 / 12) - 1;
  const n = anios * 12;
  return i === 0 ? aporte * n : aporte * ((Math.pow(1 + i, n) - 1) / i);
}

/** Lo que podrá comprar `monto` dentro de `anios`, en pesos de hoy, con una inflación anual (en %). */
export function poderAdquisitivo(monto: number, inflacionPct: number, anios: number): number {
  return monto / Math.pow(1 + inflacionPct / 100, anios);
}

// ---- qué clase de gasto es un movimiento ----------------------------------
// Hay dos criterios distintos y los dos hacen falta; antes cada módulo escribía
// el suyo a mano y uno de ellos, en hábitos, se llamaba "corriente" aunque era
// el otro.

/** Lo que ata un movimiento a una deuda o a una meta (0023 y 0024). */
type Vinculos = Partial<Pick<Movimiento, "deuda_id" | "meta_id">>;

type MovimientoClasificable = Pick<Movimiento, "clase" | "extraordinario" | "gasto_id" | "pendiente_id"> & Vinculos;

/** Sale de la cuenta pero no es gasto del presupuesto: la cuota de una deuda
 *  o el aporte a una meta. Va aparte en el balance y en el cierre. */
function esPagoAtado(m: Vinculos): boolean {
  return Boolean(m.deuda_id) || Boolean(m.meta_id);
}

/** Gasto del día a día: el que se compara con el presupuesto. */
export function esGastoCorriente(m: Pick<Movimiento, "clase" | "extraordinario"> & Vinculos): boolean {
  return m.clase === "gasto" && !m.extraordinario && !esPagoAtado(m);
}

/** Pago de la cuota de una deuda, registrado desde Pagos del mes. */
export function esPagoDeCuota(m: Pick<Movimiento, "clase"> & Vinculos): boolean {
  return m.clase === "gasto" && Boolean(m.deuda_id);
}

/** Aporte a una meta, registrado desde Pagos del mes: es ahorro. */
export function esAporteAMeta(m: Pick<Movimiento, "clase"> & Vinculos): boolean {
  return m.clase === "gasto" && Boolean(m.meta_id) && !m.deuda_id;
}

/** Gasto puntual que se aparta para no deformar la comparación con el presupuesto. */
export function esGastoExtraordinario(m: Pick<Movimiento, "clase" | "extraordinario"> & Vinculos): boolean {
  return m.clase === "gasto" && Boolean(m.extraordinario) && !esPagoAtado(m);
}

/**
 * Gasto corriente que nadie planeó: no salió de la lista de pagos del mes
 * (fijos ni extras). Es lo que miran hábitos y la catalogación del oráculo,
 * porque lo planeado ya lo nombraron ellos y no es una costumbre.
 */
export function esGastoNoPlaneado(m: MovimientoClasificable): boolean {
  return esGastoCorriente(m) && !m.gasto_id && !m.pendiente_id;
}

export interface TotalesPorClase {
  ingresos: number;
  /** Todo lo que salió, corriente y extraordinario. */
  gastos: number;
  extraordinarios: number;
  /** Cuotas de deudas pagadas (movimientos con deuda_id). */
  cuotas: number;
  /** Aportes a metas (movimientos con meta_id): ahorro, no gasto. */
  aportes: number;
  /** gastos − extraordinarios − cuotas − aportes: lo que se compara con el presupuesto. */
  corrientes: number;
}

/** Cuánto entró y cuánto salió en un grupo de movimientos (un mes, una semana). */
export function totalesPorClase(
  movimientos: Array<Pick<Movimiento, "clase" | "extraordinario" | "monto"> & Vinculos>,
): TotalesPorClase {
  let ingresos = 0;
  let gastos = 0;
  let extraordinarios = 0;
  let cuotas = 0;
  let aportes = 0;
  for (const m of movimientos) {
    const monto = Number(m.monto);
    if (m.clase === "ingreso") ingresos += monto;
    else if (m.clase === "gasto") {
      gastos += monto;
      if (m.deuda_id) cuotas += monto;
      else if (m.meta_id) aportes += monto;
      else if (m.extraordinario) extraordinarios += monto;
    }
  }
  return {
    ingresos,
    gastos,
    extraordinarios,
    cuotas,
    aportes,
    corrientes: gastos - extraordinarios - cuotas - aportes,
  };
}

export interface EntradaCalculo {
  ingresos: Ingreso[];
  gastos: GastoPresupuesto[];
  deudas: Deuda[];
  metas: Meta[];
  /** Id de cada integrante. `idB` es null mientras la pareja no se una. */
  idA: string | null;
  idB: string | null;
  reparto: Reparto;
}

export interface CorteRegla {
  fraccion: number;
  valor: number;
  objetivo: number;
  direccion: "max" | "min";
  estado: "ok" | "warn" | "crit";
}

export interface Finanzas {
  ingresoA: number;
  ingresoB: number;
  ingreso: number;
  participacionA: number;
  participacionB: number;

  gastos: number;
  gastosFijos: number;
  gastosVariables: number;
  gastoComun: number;
  gastoA: number;
  gastoB: number;
  porCategoria: Array<{ categoria: Categoria; monto: number }>;

  cuotas: number;
  cuotaA: number;
  cuotaB: number;
  cuotaComun: number;
  /** Cuotas descontadas por nómina: no salen de la cuenta. */
  cuotasNomina: number;
  deudaTotal: number;

  aportes: number;
  aporteA: number;
  aporteB: number;
  aporteComun: number;
  ahorrado: number;

  disponible: number;
  libre: number;
  tasaAhorro: number;

  bote: number;
  boteA: number;
  boteB: number;
  propioA: number;
  propioB: number;
  quedaA: number;
  quedaB: number;

  regla: { necesidades: CorteRegla; gustos: CorteRegla; ahorro: CorteRegla };

  costoVida: number;
  fondo: number;
  fondoObjetivo: number;
  fondoAporte: number;
  mesesColchon: number;
}

function suma<T>(filas: T[], valor: (f: T) => number): number {
  return filas.reduce((acc, f) => acc + valor(f), 0);
}

function estadoRegla(
  fraccion: number,
  objetivo: number,
  direccion: "max" | "min",
): CorteRegla["estado"] {
  if (direccion === "max") {
    if (fraccion <= objetivo) return "ok";
    return fraccion <= objetivo * 1.2 ? "warn" : "crit";
  }
  if (fraccion >= objetivo) return "ok";
  return fraccion >= objetivo / 2 ? "warn" : "crit";
}

/**
 * Todo el motor financiero en una función pura: mismos datos, mismo
 * resultado, sin tocar el DOM ni la red. Eso la hace trivial de probar.
 */
export function calcularFinanzas(e: EntradaCalculo): Finanzas {
  const deA = <T extends { usuario_id: string | null }>(f: T) => e.idA !== null && f.usuario_id === e.idA;
  const deB = <T extends { usuario_id: string | null }>(f: T) => e.idB !== null && f.usuario_id === e.idB;
  const comun = <T extends { usuario_id: string | null }>(f: T) => f.usuario_id === null;

  const ingresoA = suma(e.ingresos.filter(deA), ingresoMensual);
  const ingresoB = suma(e.ingresos.filter(deB), ingresoMensual);
  const ingresoComun = suma(e.ingresos.filter(comun), ingresoMensual);
  const ingreso = ingresoA + ingresoB + ingresoComun;

  // El ingreso del hogar se reparte por igual para medir la participación.
  const baseA = ingresoA + ingresoComun / 2;
  const baseB = ingresoB + ingresoComun / 2;
  const totalBase = baseA + baseB;
  const participacionA = totalBase > 0 ? baseA / totalBase : 0.5;
  const participacionB = 1 - participacionA;

  // Todo gasto se mensualiza antes de sumarse: mezclar un pago anual con uno
  // quincenal sin normalizar daría un total que no significa nada.
  const monto = gastoMensual;
  const gastos = suma(e.gastos, monto);
  const gastosFijos = suma(e.gastos.filter((g) => g.tipo === "fijo"), monto);
  const gastoComun = suma(e.gastos.filter(comun), monto);
  const gastoA = suma(e.gastos.filter(deA), monto);
  const gastoB = suma(e.gastos.filter(deB), monto);

  const porCategoria = CATEGORIAS.map((categoria) => ({
    categoria,
    monto: suma(e.gastos.filter((g) => g.categoria === categoria), monto),
  }))
    .filter((c) => c.monto > 0)
    .sort((x, y) => y.monto - x.monto);

  const cuota = (d: { cuota: number }) => Number(d.cuota);
  // Una cuota que la empresa descuenta de la nómina nunca pasa por la cuenta:
  // el salario presupuestado ya llega sin ella, y restarla aquí la cobraría
  // dos veces. Solo cuenta donde se mide la deuda en sí (saldo, simulación).
  const porCaja = e.deudas.filter((d) => !d.descuento_nomina);
  const cuotas = suma(porCaja, cuota);
  const cuotaA = suma(porCaja.filter(deA), cuota);
  const cuotaB = suma(porCaja.filter(deB), cuota);
  const cuotaComun = suma(porCaja.filter(comun), cuota);
  const cuotasNomina = suma(e.deudas.filter((d) => d.descuento_nomina), cuota);
  const deudaTotal = suma(e.deudas, (d) => Number(d.saldo));

  const aporte = (m: { aporte: number }) => Number(m.aporte);
  const aportes = suma(e.metas, aporte);
  const aporteA = suma(e.metas.filter(deA), aporte);
  const aporteB = suma(e.metas.filter(deB), aporte);
  const aporteComun = suma(e.metas.filter(comun), aporte);
  const ahorrado = suma(e.metas, (m) => Number(m.acumulado));

  const disponible = ingreso - gastos - cuotas;
  const libre = disponible - aportes;
  const tasaAhorro = ingreso > 0 ? disponible / ingreso : 0;

  // El bote común: lo que se paga entre los dos.
  const bote = gastoComun + cuotaComun + aporteComun;
  const fraccionA = e.reparto === "mitad" ? 0.5 : participacionA;
  const boteA = bote * fraccionA;
  const boteB = bote - boteA;

  const propioA = gastoA + cuotaA + aporteA;
  const propioB = gastoB + cuotaB + aporteB;
  const quedaA = baseA - boteA - propioA;
  const quedaB = baseB - boteB - propioB;

  const esenciales = suma(
    e.gastos.filter((g) => CATEGORIAS_ESENCIALES.includes(g.categoria)),
    monto,
  );
  const necesidadesValor = esenciales + cuotas;
  const gustosValor = gastos - esenciales;
  const frac = (v: number) => (ingreso > 0 ? v / ingreso : 0);

  const regla = {
    necesidades: {
      fraccion: frac(necesidadesValor),
      valor: necesidadesValor,
      objetivo: 0.5,
      direccion: "max" as const,
      estado: estadoRegla(frac(necesidadesValor), 0.5, "max"),
    },
    gustos: {
      fraccion: frac(gustosValor),
      valor: gustosValor,
      objetivo: 0.3,
      direccion: "max" as const,
      estado: estadoRegla(frac(gustosValor), 0.3, "max"),
    },
    ahorro: {
      fraccion: frac(disponible),
      valor: disponible,
      objetivo: 0.2,
      direccion: "min" as const,
      estado: estadoRegla(frac(disponible), 0.2, "min"),
    },
  };

  // Si el ingreso se corta, el descuento de nómina también: esa cuota vuelve
  // a salir del bolsillo, así que el colchón debe cubrirla.
  const costoVida = gastos + cuotas + cuotasNomina;
  const emergencia = e.metas.filter((m) => m.es_emergencia);
  const fondo = suma(emergencia, (m) => Number(m.acumulado));

  return {
    ingresoA: baseA,
    ingresoB: baseB,
    ingreso,
    participacionA,
    participacionB,
    gastos,
    gastosFijos,
    gastosVariables: gastos - gastosFijos,
    gastoComun,
    gastoA,
    gastoB,
    porCategoria,
    cuotas,
    cuotaA,
    cuotasNomina,
    cuotaB,
    cuotaComun,
    deudaTotal,
    aportes,
    aporteA,
    aporteB,
    aporteComun,
    ahorrado,
    disponible,
    libre,
    tasaAhorro,
    bote,
    boteA,
    boteB,
    propioA,
    propioB,
    quedaA,
    quedaB,
    regla,
    costoVida,
    fondo,
    fondoObjetivo: suma(emergencia, (m) => Number(m.objetivo)),
    fondoAporte: suma(emergencia, (m) => Number(m.aporte)),
    mesesColchon: costoVida > 0 ? fondo / costoVida : 0,
  };
}

export interface IngresoContraPlan {
  real: number;
  plan: number;
  /** real − plan: negativo = entró menos de lo presupuestado. */
  diferencia: number;
  /** El mes todavía no termina: lo que falta puede llegar (la quincena del
   *  15 o la de fin de mes), así que la diferencia aún no es definitiva. */
  enCurso: boolean;
}

/**
 * El ingreso real de un mes contra el presupuestado. Con el corte activo, el
 * mes contable ya trae sus dos quincenas (la de fin del mes anterior y la del
 * 15), así que se compara con el ingreso mensual del plan sin ajustes.
 */
export function ingresoContraPlan(real: number, plan: number, mes: string, hoy: string): IngresoContraPlan {
  return { real, plan, diferencia: real - plan, enCurso: mes >= hoy.slice(0, 7) };
}
