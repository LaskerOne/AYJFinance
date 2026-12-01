import { normalizar } from "@/lib/habitos";
import type { Categoria, Concepto, Movimiento } from "@/models/dominio";

/**
 * Conceptos frecuentes: los gastos de siempre, para anotarlos con un toque.
 *
 * Dos preguntas puras: en qué orden mostrarlos (el más usado primero, que es
 * el que más se busca) y cuáles proponer desde el historial (lo que ya se
 * anota a mano una y otra vez, con la categoría y quien paga de costumbre).
 */

/** Ventana del historial que cuenta como "de costumbre". Más atrás, un gasto
 *  que dejaron de hacer seguiría arriba solo por inercia. */
const DIAS_VENTANA = 90;
/** Veces en la ventana para proponerlo: menos es coincidencia. */
const VECES_PARA_SUGERIR = 3;

function haceDias(hoy: string, dias: number): string {
  const d = new Date(`${hoy}T00:00:00`);
  d.setDate(d.getDate() - dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Gastos anotados a mano en la ventana. Los registrados desde un fijo del
 *  presupuesto o un pendiente del mes ya tienen su propio atajo. */
function gastosRecientes(movimientos: Movimiento[], hoy: string): Movimiento[] {
  const desde = haceDias(hoy, DIAS_VENTANA);
  return movimientos.filter(
    (m) =>
      m.clase === "gasto" &&
      m.fecha >= desde &&
      m.fecha <= hoy &&
      !m.gasto_id &&
      !m.pendiente_id &&
      !m.deuda_id &&
      !m.meta_id &&
      normalizar(m.concepto) !== "",
  );
}

/** El valor que más se repite; en empate, el primero que apareció. */
function moda<T>(valores: T[]): T {
  const cuenta = new Map<T, number>();
  for (const v of valores) cuenta.set(v, (cuenta.get(v) ?? 0) + 1);
  let mejor = valores[0];
  let veces = 0;
  for (const [v, n] of cuenta) {
    if (n > veces) {
      mejor = v;
      veces = n;
    }
  }
  return mejor;
}

/**
 * Los frecuentes del más usado al menos usado en los últimos 90 días; en
 * empate (o sin uso), el orden en que los guardaron.
 */
export function ordenarPorUso(conceptos: Concepto[], movimientos: Movimiento[], hoy: string): Concepto[] {
  const usos = new Map<string, number>();
  for (const m of gastosRecientes(movimientos, hoy)) {
    const clave = normalizar(m.concepto);
    usos.set(clave, (usos.get(clave) ?? 0) + 1);
  }
  const uso = (c: Concepto) => usos.get(normalizar(c.nombre)) ?? 0;
  return [...conceptos].sort((a, b) => uso(b) - uso(a) || a.orden - b.orden);
}

export interface ConceptoSugerido {
  nombre: string;
  categoria: Categoria;
  pagado_por: string | null;
  pagado_entre_dos: boolean;
  compartido: boolean;
  /** Solo si casi siempre cuesta lo mismo (±10 %): un pasaje, un plan. */
  monto: number | null;
  veces: number;
}

/**
 * Lo que se anota a mano una y otra vez y todavía no es frecuente.
 *
 * Agrupa por concepto normalizado ("Arepas" y "arepas" son lo mismo) y, de
 * cada grupo, propone la forma de escribirlo, la categoría y quien paga que
 * más se repiten. El monto solo se propone cuando es estable: si varía, fijar
 * uno obligaría a corregirlo cada vez.
 */
export function sugerirConceptos(
  movimientos: Movimiento[],
  existentes: Concepto[],
  hoy: string,
  maximo = 8,
): ConceptoSugerido[] {
  const yaEstan = new Set(existentes.map((c) => normalizar(c.nombre)));
  const grupos = new Map<string, Movimiento[]>();
  for (const m of gastosRecientes(movimientos, hoy)) {
    const clave = normalizar(m.concepto);
    if (yaEstan.has(clave)) continue;
    grupos.set(clave, [...(grupos.get(clave) ?? []), m]);
  }

  const salida: ConceptoSugerido[] = [];
  for (const grupo of grupos.values()) {
    if (grupo.length < VECES_PARA_SUGERIR) continue;
    const montos = grupo.map((m) => Number(m.monto)).sort((a, b) => a - b);
    const mediana = montos[Math.floor(montos.length / 2)];
    const estable = mediana > 0 && montos.every((v) => Math.abs(v - mediana) <= mediana * 0.1);
    const entreDos = moda(grupo.map((m) => m.pagado_entre_dos === true));
    salida.push({
      nombre: moda(grupo.map((m) => m.concepto.trim())),
      categoria: moda(grupo.map((m) => m.categoria)) as Categoria,
      pagado_por: entreDos ? null : moda(grupo.map((m) => m.pagado_por)),
      pagado_entre_dos: entreDos,
      compartido: moda(grupo.map((m) => m.compartido)),
      monto: estable ? mediana : null,
      veces: grupo.length,
    });
  }
  return salida.sort((a, b) => b.veces - a.veces).slice(0, maximo);
}

/** Si un nombre ya está entre los frecuentes (sin importar mayúsculas ni
 *  tildes): el formulario no ofrece guardarlo dos veces. */
export function yaEsFrecuente(nombre: string, conceptos: Concepto[]): boolean {
  const clave = normalizar(nombre);
  return clave !== "" && conceptos.some((c) => normalizar(c.nombre) === clave);
}
