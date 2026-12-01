import type { Deuda, GastoPresupuesto, Meta, Movimiento } from "@/models/dominio";
import { gastoMensual } from "@/lib/calculos";
import { esPuntual, faltaMesDePago, tocaEnMes } from "@/lib/proyeccion";

/**
 * Los fijos del mes: qué gastos fijos del presupuesto tocan en un mes dado,
 * cuáles ya están registrados como movimiento y cuáles parecen haberse
 * digitado a mano sin el vínculo. Es la base del panel que los registra con
 * un clic.
 */

export interface FijoDelMes {
  gasto: GastoPresupuesto;
  /** Lo que se paga ese mes: el ciclo entero si es periódico con mes de pago,
   *  o el equivalente mensual (dos quincenas, por ejemplo). */
  monto: number;
  /** Fecha propuesta para el movimiento (YYYY-MM-DD). */
  fecha: string;
  /** El movimiento que lo registró, si ya está. */
  registrado: Movimiento | null;
  /** Un movimiento sin vínculo que parece ser este pago: mismo mes, misma
   *  categoría y concepto o monto parecidos. Evita duplicar lo que ya
   *  digitaron a mano antes de existir la lista. */
  parecido: Movimiento | null;
}

export interface FijosDelMes {
  fijos: FijoDelMes[];
  /** Fijos periódicos (bimestral, anual…) sin mes de pago: no se sabe en qué
   *  mes tocan, así que no entran a la lista. */
  sinMes: number;
}

/** Últimos días de cada mes: un día de pago 31 cae el 30 o el 28. */
function fechaDelMes(periodo: string, dia: number): string {
  const [a, m] = periodo.split("-").map(Number);
  const ultimo = new Date(a, m, 0).getDate();
  return `${periodo}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
}

/** Minúsculas sin tildes ni signos: "Energía (EPM)" → "energia epm". */
function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function seParecen(g: GastoPresupuesto, monto: number, m: Movimiento): boolean {
  if (m.clase !== "gasto" || m.categoria !== g.categoria) return false;
  const a = normalizar(g.concepto);
  const b = normalizar(m.concepto);
  const mismoConcepto = a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a));
  const mismoMonto = monto > 0 && Math.abs(Number(m.monto) - monto) <= monto * 0.01;
  return mismoConcepto || mismoMonto;
}

/**
 * @param periodo Mes a revisar, "YYYY-MM".
 * @param hoy Fecha de hoy "YYYY-MM-DD": en el mes en curso, un fijo sin día
 *            de pago se propone con la fecha de hoy; en otro mes, el día 1.
 */
export function fijosDelMes(
  gastos: GastoPresupuesto[],
  movimientos: Movimiento[],
  periodo: string,
  hoy: string,
): FijosDelMes {
  const mes = Number(periodo.slice(5, 7));
  const delMes = movimientos.filter((m) => m.fecha.startsWith(periodo));
  const fijos = gastos.filter((g) => g.tipo === "fijo" && Number(g.monto) > 0);

  const sinMes = fijos.filter(faltaMesDePago).length;
  const tocan = fijos.filter((g) => tocaEnMes(g, mes));

  // Un movimiento a mano solo puede «parecerse» a un fijo: el primero que lo
  // reclama se lo queda, para no sugerir el mismo pago dos veces.
  const reclamados = new Set<string>();

  const lista = tocan.map((g): FijoDelMes => {
    const monto = esPuntual(g) ? Number(g.monto) : gastoMensual(g);
    const registrado = delMes.find((m) => m.gasto_id === g.id) ?? null;
    let parecido: Movimiento | null = null;
    if (!registrado) {
      parecido =
        delMes.find((m) => !m.gasto_id && !reclamados.has(m.id) && seParecen(g, monto, m)) ?? null;
      if (parecido) reclamados.add(parecido.id);
    }
    const dia = g.dia_pago ?? (hoy.startsWith(periodo) ? Number(hoy.slice(8, 10)) : 1);
    return { gasto: g, monto, fecha: fechaDelMes(periodo, dia), registrado, parecido };
  });

  // Por fecha de pago; los ya registrados al final, que ya no piden nada.
  lista.sort(
    (x, y) =>
      Number(Boolean(x.registrado)) - Number(Boolean(y.registrado)) ||
      x.fecha.localeCompare(y.fecha) ||
      x.gasto.orden - y.gasto.orden,
  );

  return { fijos: lista, sinMes };
}

export interface CuotaDelMes {
  deuda: Deuda;
  /** Cuota más seguro y cuota de manejo: lo que sale de la cuenta. */
  monto: number;
  /** Fecha propuesta (YYYY-MM-DD): su día de pago, o hoy / el día 1. */
  fecha: string;
  /** El movimiento que la pagó, si ya está. */
  registrado: Movimiento | null;
  /** Un gasto anotado a mano que parece ser esta cuota (antes de existir el
   *  registro desde Pagos del mes se anotaban así): mismo mes, sin vínculo, y
   *  el nombre de la deuda en el concepto o el mismo monto. */
  parecido: Movimiento | null;
}

/**
 * Las cuotas que tocan en un mes, para registrarlas desde Pagos del mes como
 * los fijos. Quedan fuera las deudas ya pagadas, las que no tienen cuota y
 * las que se descuentan por nómina, que nunca pasan por la cuenta.
 */
export function cuotasDelMes(deudas: Deuda[], movimientos: Movimiento[], periodo: string, hoy: string): CuotaDelMes[] {
  const delMes = movimientos.filter((m) => m.fecha.startsWith(periodo) && m.clase === "gasto");
  // Como en los fijos: un movimiento a mano solo se lo queda una cuota.
  const reclamados = new Set<string>();
  return deudas
    .filter((d) => !d.descuento_nomina && Number(d.cuota) > 0)
    .map((d): CuotaDelMes => {
      const registrado = delMes.find((m) => m.deuda_id === d.id) ?? null;
      const monto = Number(d.cuota) + Number(d.seguro_mensual ?? 0) + Number(d.cuota_manejo ?? 0);
      let parecido: Movimiento | null = null;
      if (!registrado) {
        const nombre = normalizar(d.nombre);
        parecido =
          delMes.find((m) => {
            if (m.deuda_id || m.meta_id || m.gasto_id || m.pendiente_id || reclamados.has(m.id)) return false;
            const concepto = normalizar(m.concepto);
            const mismoNombre = nombre.length >= 3 && concepto.includes(nombre);
            const mismoMonto = Math.abs(Number(m.monto) - monto) <= monto * 0.01;
            return mismoNombre || mismoMonto;
          }) ?? null;
        if (parecido) reclamados.add(parecido.id);
      }
      const dia = d.dia_pago ?? (hoy.startsWith(periodo) ? Number(hoy.slice(8, 10)) : 1);
      return { deuda: d, monto, fecha: fechaDelMes(periodo, dia), registrado, parecido };
    })
    // Una deuda saldada desaparece, salvo que su última cuota se haya
    // registrado este mes: esa sigue a la vista, con su ✓.
    .filter((c) => Number(c.deuda.saldo) > 0.5 || c.registrado)
    .sort(
      (x, y) =>
        Number(Boolean(x.registrado)) - Number(Boolean(y.registrado)) ||
        x.fecha.localeCompare(y.fecha) ||
        x.deuda.orden - y.deuda.orden,
    );
}

export interface AporteDelMes {
  meta: Meta;
  /** El aporte mensual, sin pasarse de lo que le falta a la meta. */
  monto: number;
  /** Fecha propuesta: hoy en el mes en curso, el día 1 en otro. */
  fecha: string;
  /** El movimiento que lo registró, si ya está. */
  registrado: Movimiento | null;
  /** Un gasto anotado a mano que parece ser este aporte: mismo mes, sin
   *  vínculo, y el nombre de la meta en el concepto o el mismo monto. */
  parecido: Movimiento | null;
}

/**
 * Los aportes a metas que tocan en un mes, para registrarlos desde Pagos del
 * mes. Quedan fuera las metas sin aporte y las ya cumplidas, salvo que su
 * último aporte se haya registrado este mes (sigue a la vista con su ✓).
 */
export function aportesDelMes(metas: Meta[], movimientos: Movimiento[], periodo: string, hoy: string): AporteDelMes[] {
  const delMes = movimientos.filter((m) => m.fecha.startsWith(periodo) && m.clase === "gasto");
  const fecha = hoy.startsWith(periodo) ? hoy : `${periodo}-01`;
  const reclamados = new Set<string>();
  return metas
    .filter((m) => Number(m.aporte) > 0)
    .map((meta): AporteDelMes => {
      const registrado = delMes.find((m) => m.meta_id === meta.id) ?? null;
      const falta = Number(meta.objetivo) > 0 ? Number(meta.objetivo) - Number(meta.acumulado) : Infinity;
      const monto = Math.max(0, Math.min(Number(meta.aporte), falta));
      let parecido: Movimiento | null = null;
      if (!registrado) {
        const nombre = normalizar(meta.nombre);
        parecido =
          delMes.find((m) => {
            if (m.deuda_id || m.meta_id || m.gasto_id || m.pendiente_id || reclamados.has(m.id)) return false;
            const mismoNombre = nombre.length >= 3 && normalizar(m.concepto).includes(nombre);
            const mismoMonto = monto > 0 && Math.abs(Number(m.monto) - monto) <= monto * 0.01;
            return mismoNombre || mismoMonto;
          }) ?? null;
        if (parecido) reclamados.add(parecido.id);
      }
      return { meta, monto, fecha, registrado, parecido };
    })
    .filter((a) => a.monto > 0 || a.registrado)
    .sort((x, y) => Number(Boolean(x.registrado)) - Number(Boolean(y.registrado)) || x.meta.orden - y.meta.orden);
}
