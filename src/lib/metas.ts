import type { Meta } from "@/models/dominio";

/**
 * El conjunto de las metas de ahorro: cuánto llevan, cuánto buscan, cuántas
 * cumplieron y cómo crece el total al ritmo de aporte actual.
 *
 * Antes se calculaba dentro de la pantalla de Metas, contra la regla de que
 * ninguna fórmula vive en un componente.
 */
export interface ResumenMetas {
  acumulado: number;
  objetivo: number;
  /** Metas con objetivo que ya llegaron a él. Una meta sin objetivo no cuenta. */
  cumplidas: number;
  /**
   * El total ahorrado mes a mes, empezando hoy (posición 0), sumando el aporte
   * mensual. El horizonte llega hasta cubrir lo que falta con dos meses de
   * aire, entre 6 y 36 meses para que la gráfica se lea; sin aporte, 12.
   */
  proyeccion: number[];
}

const HORIZONTE_MIN = 6;
const HORIZONTE_MAX = 36;
const HORIZONTE_SIN_APORTE = 12;
const MESES_DE_AIRE = 2;

export function resumenDeMetas(
  metas: Array<Pick<Meta, "acumulado" | "objetivo">>,
  aporteMensual: number,
): ResumenMetas {
  const acumulado = metas.reduce((s, m) => s + Number(m.acumulado), 0);
  const objetivo = metas.reduce((s, m) => s + Number(m.objetivo), 0);
  const cumplidas = metas.filter(
    (m) => Number(m.objetivo) > 0 && Number(m.acumulado) >= Number(m.objetivo),
  ).length;

  const falta = Math.max(0, objetivo - acumulado);
  const horizonte =
    aporteMensual > 0
      ? Math.min(HORIZONTE_MAX, Math.max(HORIZONTE_MIN, Math.ceil(falta / aporteMensual) + MESES_DE_AIRE))
      : HORIZONTE_SIN_APORTE;
  const proyeccion = Array.from({ length: horizonte + 1 }, (_, i) => acumulado + aporteMensual * i);

  return { acumulado, objetivo, cumplidas, proyeccion };
}
