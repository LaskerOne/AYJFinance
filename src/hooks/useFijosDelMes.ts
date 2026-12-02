import { useMemo } from "react";
import { useHogar } from "@/contexts/HogarContext";
import {
  aportesDelMes,
  cuotasDelMes,
  fijosDelMes,
  type AporteDelMes,
  type CuotaDelMes,
  type FijosDelMes,
} from "@/lib/fijos";
import { hoyISO } from "@/lib/formato";

/** Los gastos fijos que tocan en `periodo` ("YYYY-MM") y su estado de
 *  registro, recalculados solo cuando cambian el presupuesto o los movimientos. */
export function useFijosDelMes(periodo: string): FijosDelMes {
  const { gastos, movimientos } = useHogar();
  return useMemo(() => fijosDelMes(gastos, movimientos, periodo, hoyISO()), [gastos, movimientos, periodo]);
}

/** Las cuotas de deudas que tocan en `periodo`, para registrarlas desde la
 *  misma lista de pagos del mes. */
export function useCuotasDelMes(periodo: string): CuotaDelMes[] {
  const { deudas, movimientos } = useHogar();
  return useMemo(() => cuotasDelMes(deudas, movimientos, periodo, hoyISO()), [deudas, movimientos, periodo]);
}

/** Los aportes a metas que tocan en `periodo`, para registrarlos desde la
 *  misma lista de pagos del mes. */
export function useAportesDelMes(periodo: string): AporteDelMes[] {
  const { metas, movimientos } = useHogar();
  return useMemo(() => aportesDelMes(metas, movimientos, periodo, hoyISO()), [metas, movimientos, periodo]);
}
