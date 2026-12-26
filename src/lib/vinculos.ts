import { capitalDeLaCuota } from "@/lib/deudas";
import type { Deuda, Meta, Movimiento } from "@/models/dominio";

/**
 * A qué va un gasto: a una categoría del presupuesto, a la cuota de una
 * deuda o al aporte de una meta.
 *
 * Las cuotas y los aportes no se proponen en "Pagos del mes" (varían de un
 * mes a otro): se etiquetan al anotarlos, eligiendo la deuda o la meta en el
 * mismo desplegable de la categoría. Este módulo traduce esa elección a los
 * campos del movimiento y a lo que cambia en la deuda (el saldo baja en la
 * parte de capital) o en la meta (el acumulado sube en lo aportado).
 */

export type Vinculo =
  | { tipo: "categoria"; categoria: string }
  | { tipo: "deuda"; id: string }
  | { tipo: "meta"; id: string };

/** Valor de una opción del desplegable: "cat:Mercado", "deuda:<id>", "meta:<id>". */
export function valorDeVinculo(v: Vinculo): string {
  return v.tipo === "categoria" ? `cat:${v.categoria}` : `${v.tipo}:${v.id}`;
}

export function leerVinculo(valor: string): Vinculo {
  if (valor.startsWith("deuda:")) return { tipo: "deuda", id: valor.slice(6) };
  if (valor.startsWith("meta:")) return { tipo: "meta", id: valor.slice(5) };
  return { tipo: "categoria", categoria: valor.startsWith("cat:") ? valor.slice(4) : valor };
}

/** El vínculo que tiene hoy un movimiento. */
export function vinculoDe(m: Pick<Movimiento, "categoria"> & Partial<Pick<Movimiento, "deuda_id" | "meta_id">>): Vinculo {
  if (m.deuda_id) return { tipo: "deuda", id: m.deuda_id };
  if (m.meta_id) return { tipo: "meta", id: m.meta_id };
  return { tipo: "categoria", categoria: m.categoria };
}

export interface CambiosDeVinculo {
  /** Campos a guardar en el movimiento. */
  movimiento: { categoria: string; deuda_id: string | null; meta_id: string | null; capital: number | null };
  /** Saldos nuevos de las deudas que cambian (la que deja y la que toma). */
  deudas: Array<{ id: string; saldo: number }>;
  /** Acumulados nuevos de las metas que cambian. */
  metas: Array<{ id: string; acumulado: number }>;
}

/**
 * Qué cambia al pasar un movimiento de un vínculo a otro. Sirve igual para
 * uno nuevo (sin vínculo previo) que para retocar uno ya anotado: lo que el
 * vínculo anterior le había hecho a su deuda o meta se deshace, y lo del
 * nuevo se aplica.
 *
 * Una cuota o un aporte guardan la categoría "Otros" solo porque la columna
 * la exige: no entran a la comparación con el presupuesto.
 */
export function cambiosAlVincular(
  m: Pick<Movimiento, "categoria" | "monto"> & Partial<Pick<Movimiento, "deuda_id" | "meta_id" | "capital">>,
  nuevo: Vinculo,
  deudas: Deuda[],
  metas: Meta[],
): CambiosDeVinculo {
  const monto = Number(m.monto);
  const saldos = new Map(deudas.map((d) => [d.id, Number(d.saldo)]));
  const acumulados = new Map(metas.map((x) => [x.id, Number(x.acumulado)]));
  const tocadasD = new Set<string>();
  const tocadasM = new Set<string>();

  // Deshacer el vínculo anterior.
  if (m.deuda_id && saldos.has(m.deuda_id) && Number(m.capital) > 0) {
    saldos.set(m.deuda_id, (saldos.get(m.deuda_id) ?? 0) + Number(m.capital));
    tocadasD.add(m.deuda_id);
  }
  if (m.meta_id && acumulados.has(m.meta_id)) {
    acumulados.set(m.meta_id, Math.max(0, (acumulados.get(m.meta_id) ?? 0) - monto));
    tocadasM.add(m.meta_id);
  }

  // Aplicar el nuevo.
  let movimiento: CambiosDeVinculo["movimiento"];
  if (nuevo.tipo === "deuda") {
    const d = deudas.find((x) => x.id === nuevo.id);
    // El capital se calcula sobre el saldo ya sin lo que el vínculo anterior
    // le había bajado: si se re-etiqueta a la misma deuda, el resultado es el
    // mismo que registrarla por primera vez.
    const saldoBase = saldos.get(nuevo.id) ?? Number(d?.saldo ?? 0);
    const capital = d ? capitalDeLaCuota({ saldo: saldoBase, tasa_ea: d.tasa_ea }, monto) : 0;
    if (d) {
      saldos.set(d.id, Math.max(0, saldoBase - capital));
      tocadasD.add(d.id);
    }
    movimiento = { categoria: "Otros", deuda_id: nuevo.id, meta_id: null, capital };
  } else if (nuevo.tipo === "meta") {
    if (acumulados.has(nuevo.id)) {
      acumulados.set(nuevo.id, (acumulados.get(nuevo.id) ?? 0) + monto);
      tocadasM.add(nuevo.id);
    }
    movimiento = { categoria: "Otros", deuda_id: null, meta_id: nuevo.id, capital: null };
  } else {
    movimiento = { categoria: nuevo.categoria, deuda_id: null, meta_id: null, capital: null };
  }

  return {
    movimiento,
    deudas: [...tocadasD].map((id) => ({ id, saldo: saldos.get(id) ?? 0 })),
    metas: [...tocadasM].map((id) => ({ id, acumulado: acumulados.get(id) ?? 0 })),
  };
}
