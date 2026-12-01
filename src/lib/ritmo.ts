import { esGastoCorriente } from "@/lib/calculos";
import type { Movimiento } from "@/models/dominio";

/**
 * El ritmo de gasto de un mes: cuánto se gastó cada día, cuánto va acumulado
 * y cómo va contra el ritmo parejo que llevaría justo al presupuesto el
 * último día.
 *
 * Solo cuenta el gasto corriente: lo extraordinario va aparte del
 * presupuesto, y meterlo aquí haría ver "pasado de ritmo" un mes que va bien
 * salvo por una compra puntual.
 */

export interface RitmoDelMes {
  /** Días que tiene el mes. */
  dias: number;
  /** Gasto de cada día, índice 0 = día 1. Siempre `dias` posiciones. */
  porDia: number[];
  /** Acumulado día a día hasta `hastaDia` (las posiciones siguientes no existen). */
  acumulado: number[];
  /** Último día con datos: hoy en el mes en curso, el último en uno pasado,
   *  0 en uno futuro. */
  hastaDia: number;
  presupuesto: number;
  /** Lo que llevaría el ritmo parejo en `hastaDia`. */
  idealHoy: number;
  /** Acumulado menos ideal en `hastaDia`: positivo = van por encima. */
  diferencia: number;
  /** Cómo cerraría el mes a este ritmo. Solo en el mes en curso y con al
   *  menos 3 días: antes, un solo mercado proyecta un mes absurdo. */
  proyeccion: number | null;
}

/** Ritmo parejo: el presupuesto repartido por igual entre los días del mes. */
export function ideal(presupuesto: number, dia: number, dias: number): number {
  return dias > 0 ? (presupuesto * dia) / dias : 0;
}

export function ritmoDelMes(
  movimientos: Array<Pick<Movimiento, "clase" | "extraordinario" | "fecha" | "monto"> & Partial<Pick<Movimiento, "deuda_id">>>,
  mes: string,
  hoy: string,
  presupuesto: number,
): RitmoDelMes {
  const [a, m] = mes.split("-").map(Number);
  const dias = new Date(a, m, 0).getDate();
  const mesHoy = hoy.slice(0, 7);
  const hastaDia = mes < mesHoy ? dias : mes === mesHoy ? Number(hoy.slice(8, 10)) : 0;

  const porDia = Array.from({ length: dias }, () => 0);
  for (const mov of movimientos) {
    if (!esGastoCorriente(mov) || !mov.fecha.startsWith(mes)) continue;
    const dia = Number(mov.fecha.slice(8, 10));
    if (dia >= 1 && dia <= dias) porDia[dia - 1] += Number(mov.monto);
  }

  const acumulado: number[] = [];
  for (let i = 0; i < hastaDia; i++) acumulado.push((acumulado[i - 1] ?? 0) + porDia[i]);

  const llevan = acumulado[hastaDia - 1] ?? 0;
  const idealHoy = ideal(presupuesto, hastaDia, dias);
  const enCurso = mes === mesHoy;

  return {
    dias,
    porDia,
    acumulado,
    hastaDia,
    presupuesto,
    idealHoy,
    diferencia: llevan - idealHoy,
    proyeccion: enCurso && hastaDia >= 3 ? (llevan / hastaDia) * dias : null,
  };
}
