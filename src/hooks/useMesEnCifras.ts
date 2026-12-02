import { useMemo } from "react";
import { useHogar } from "@/contexts/HogarContext";
import { useFinanzas } from "@/hooks/useFinanzas";
import { ingresoContraPlan, totalesPorClase } from "@/lib/calculos";
import { mesContable } from "@/lib/contable";
import { hoyISO } from "@/lib/formato";
import { ritmoDelMes } from "@/lib/ritmo";

/**
 * Las cifras reales de un mes, en un solo lugar: los movimientos del mes
 * contable, lo que entró y salió por clase, el ritmo del gasto contra el
 * presupuesto y el ingreso contra el plan.
 *
 * Resumen y Movimientos calculaban el "ejecutado" cada uno a su manera (uno
 * con mes UTC y contando extraordinarios, el otro con el mes contable) y
 * podían mostrar cifras distintas para el mismo mes. Ahora leen esto.
 */
export function useMesEnCifras(mes: string) {
  const { movimientos, hogar } = useHogar();
  const f = useFinanzas();
  const corte = hogar?.corte_ingresos ?? null;
  const hoy = hoyISO();

  const delMes = useMemo(
    () => movimientos.filter((m) => mesContable(m, corte) === mes),
    [movimientos, mes, corte],
  );
  const totales = useMemo(() => totalesPorClase(delMes), [delMes]);
  const ritmo = useMemo(() => ritmoDelMes(delMes, mes, hoy, f.gastos), [delMes, mes, hoy, f.gastos]);
  const ingreso = useMemo(
    () => ingresoContraPlan(totales.ingresos, f.ingreso, mes, hoy),
    [totales.ingresos, f.ingreso, mes, hoy],
  );

  return { delMes, totales, ritmo, ingreso, presupuesto: f.gastos };
}
