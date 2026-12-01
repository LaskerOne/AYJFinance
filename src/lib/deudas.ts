import type { Deuda, EstrategiaDeuda } from "@/models/dominio";

/** Convierte una tasa efectiva anual a su equivalente mes vencido. */
export function tasaMensual(efectivaAnual: number): number {
  return Math.pow(1 + Number(efectivaAnual) / 100, 1 / 12) - 1;
}

/**
 * Cuánto de una cuota pagada baja el saldo: lo que queda después del interés
 * del mes sobre el saldo actual. Nunca negativo (una cuota que no alcanza el
 * interés no abona nada) ni mayor que el saldo (la última cuota lo deja en
 * cero, no en negativo).
 */
export function capitalDeLaCuota(d: Pick<Deuda, "saldo" | "tasa_ea">, pagado: number): number {
  const saldo = Math.max(0, Number(d.saldo));
  const interes = saldo * tasaMensual(d.tasa_ea);
  return Math.round(Math.min(saldo, Math.max(0, pagado - interes)));
}

interface DeudaSim {
  id: string;
  saldo: number;
  cuota: number;
  im: number;
}

export interface Simulacion {
  /** Meses hasta quedar en cero. */
  meses: number;
  /** Intereses pagados en todo el recorrido. */
  intereses: number;
  /** Saldo total al cierre de cada mes, empezando por hoy. */
  serie: number[];
  /** True si las cuotas no alcanzan a cubrir los intereses. */
  estancado: boolean;
  sinDeudas: boolean;
  /** Por mes, lo que fue a capital por fuera de las cuotas y a qué deuda
   *  (el abono extra más las cuotas que ya se liberaron). Solo con reinversión. */
  abonos: Array<Array<{ id: string; monto: number }>>;
}

function prioritaria(items: DeudaSim[], estrategia: EstrategiaDeuda): DeudaSim | null {
  const vivas = items.filter((d) => d.saldo > 0.5);
  if (vivas.length === 0) return null;
  return vivas.reduce((mejor, d) => {
    if (estrategia === "bola") return d.saldo < mejor.saldo ? d : mejor;
    return d.im > mejor.im ? d : mejor;
  }, vivas[0]);
}

const TOPE_MESES = 600;

/**
 * Amortiza mes a mes: cobra intereses, aplica cada cuota y vuelca el
 * excedente (abono extra + cuotas que se liberan) sobre la deuda prioritaria.
 * Con `extra = 0` y sin reinversión describe el plan de "solo pagar cuotas".
 */
export function simularDeudas(
  deudas: Deuda[],
  extra: number,
  estrategia: EstrategiaDeuda,
  reinvertir: boolean,
): Simulacion {
  const items: DeudaSim[] = deudas
    .map((d) => ({ id: d.id, saldo: Number(d.saldo), cuota: Number(d.cuota), im: tasaMensual(d.tasa_ea) }))
    .filter((d) => d.saldo > 0.5);

  const total0 = items.reduce((s, d) => s + d.saldo, 0);
  if (items.length === 0) {
    return { meses: 0, intereses: 0, serie: [0], estancado: false, sinDeudas: true, abonos: [] };
  }

  const presupuesto = items.reduce((s, d) => s + d.cuota, 0) + extra;
  const serie = [total0];
  let intereses = 0;
  let mes = 0;
  let estancado = false;
  let anterior = total0;
  const abonos: Simulacion["abonos"] = [];

  while (items.some((d) => d.saldo > 0.5) && mes < TOPE_MESES) {
    mes += 1;
    let usado = 0;

    for (const d of items) {
      if (d.saldo <= 0.5) continue;
      const interes = d.saldo * d.im;
      intereses += interes;
      d.saldo += interes;
      const pago = Math.min(d.cuota, d.saldo);
      d.saldo -= pago;
      usado += pago;
    }

    const delMes: Array<{ id: string; monto: number }> = [];
    if (reinvertir) {
      let sobra = Math.max(0, presupuesto - usado);
      let vueltas = 0;
      while (sobra > 0.5 && vueltas < 50) {
        vueltas += 1;
        const objetivo = prioritaria(items, estrategia);
        if (!objetivo) break;
        const pago = Math.min(sobra, objetivo.saldo);
        objetivo.saldo -= pago;
        sobra -= pago;
        if (pago > 0.5) delMes.push({ id: objetivo.id, monto: pago });
      }
    }
    abonos.push(delMes);

    const total = items.reduce((s, d) => s + Math.max(0, d.saldo), 0);
    serie.push(total);

    // Si el saldo no baja, la cuota no cubre ni los intereses.
    if (total >= anterior - 0.5) {
      estancado = true;
      break;
    }
    anterior = total;
  }

  return {
    meses: mes,
    intereses,
    serie,
    estancado: estancado || mes >= TOPE_MESES,
    sinDeudas: false,
    abonos,
  };
}

/** Ordena las deudas según la estrategia elegida: primera = a la que atacar. */
export function ordenarPorEstrategia(deudas: Deuda[], estrategia: EstrategiaDeuda): Deuda[] {
  return [...deudas]
    .filter((d) => Number(d.saldo) > 0)
    .sort((a, b) =>
      estrategia === "bola"
        ? Number(a.saldo) - Number(b.saldo)
        : tasaMensual(b.tasa_ea) - tasaMensual(a.tasa_ea),
    );
}

/**
 * Meses que tarda una deuda en quedar en cero pagando solo su cuota, con la
 * fórmula cerrada de amortización. Infinity si la cuota no cubre los intereses.
 */
export function mesesConSuCuota(d: Pick<Deuda, "saldo" | "cuota" | "tasa_ea">): number {
  const saldo = Number(d.saldo);
  const cuota = Number(d.cuota);
  if (saldo <= 0.5) return 0;
  if (cuota <= 0) return Infinity;
  const i = tasaMensual(d.tasa_ea);
  if (i === 0) return Math.ceil(saldo / cuota);
  if (cuota <= i * saldo) return Infinity;
  return Math.ceil(-Math.log(1 - (i * saldo) / cuota) / Math.log(1 + i));
}

/**
 * En qué mes el total de cuotas cae por debajo de `umbral` × ingreso, si solo
 * se pagan las cuotas: cada deuda que termina libera la suya. Devuelve 0 si ya
 * está por debajo, null si nunca baja (alguna cuota no cubre intereses y
 * sostiene el total por encima), y la deuda cuyo fin cruza el umbral.
 */
export function mesEnQueBajaDe(
  deudas: Deuda[],
  ingreso: number,
  umbral: number,
): { mes: number; deuda: Deuda | null } | null {
  if (ingreso <= 0) return null;
  const vivas = deudas
    .filter((d) => Number(d.saldo) > 0.5 && Number(d.cuota) > 0)
    .map((d) => ({ d, meses: mesesConSuCuota(d) }))
    .sort((a, b) => a.meses - b.meses);
  let cuotas = vivas.reduce((s, v) => s + Number(v.d.cuota), 0);
  if (cuotas / ingreso <= umbral) return { mes: 0, deuda: null };
  for (const v of vivas) {
    if (!Number.isFinite(v.meses)) return null;
    cuotas -= Number(v.d.cuota);
    if (cuotas / ingreso <= umbral) return { mes: v.meses, deuda: v.d };
  }
  return null;
}

/**
 * Las deudas como quedarían tras un abono único (una prima, por ejemplo)
 * aplicado en el orden de la estrategia: primero a la prioritaria y, si la
 * salda, el sobrante a la siguiente.
 */
export function conAbonoUnico(deudas: Deuda[], monto: number, estrategia: EstrategiaDeuda): Deuda[] {
  let resta = Math.max(0, monto);
  const ajustes = new Map<string, number>();
  for (const d of ordenarPorEstrategia(deudas, estrategia)) {
    if (resta <= 0) break;
    const baja = Math.min(resta, Number(d.saldo));
    ajustes.set(d.id, Number(d.saldo) - baja);
    resta -= baja;
  }
  return deudas.map((d) => (ajustes.has(d.id) ? { ...d, saldo: ajustes.get(d.id)! } : d));
}

export interface EfectoAbono {
  /** false si no hay deuda o alguno de los dos planes nunca termina de pagar. */
  comparable: boolean;
  /** Meses hasta quedar sin deudas con el abono de hoy y con el adicional. */
  mesesActual: number;
  mesesConAdicional: number;
  mesesGanados: number;
  interesesEvitados: number;
}

/**
 * Qué cambia en el plan de deudas si a lo que ya abonan cada mes le suman
 * `adicional`: cuántos meses antes terminan y cuántos intereses dejan de
 * pagar. Es la cifra que convierte un recorte de gastos en algo concreto.
 */
export function efectoDeAbonar(
  deudas: Deuda[],
  abonoActual: number,
  adicional: number,
  estrategia: EstrategiaDeuda,
): EfectoAbono {
  const hayDeuda = deudas.some((d) => Number(d.saldo) > 0);
  const actual = simularDeudas(deudas, abonoActual, estrategia, true);
  const conAdicional = simularDeudas(deudas, abonoActual + adicional, estrategia, true);
  const comparable = hayDeuda && !actual.estancado && !conAdicional.estancado;
  return {
    comparable,
    mesesActual: actual.meses,
    mesesConAdicional: conAdicional.meses,
    mesesGanados: comparable ? Math.max(0, actual.meses - conAdicional.meses) : 0,
    interesesEvitados: comparable ? Math.max(0, actual.intereses - conAdicional.intereses) : 0,
  };
}
