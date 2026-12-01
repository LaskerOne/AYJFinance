import { useCallback, useMemo } from "react";
import { useHogar } from "@/contexts/HogarContext";
import { ordenarPorUso, sugerirConceptos, type ConceptoSugerido } from "@/lib/conceptos";
import { hoyISO } from "@/lib/formato";

/**
 * Los conceptos frecuentes del hogar, del más usado al menos, y los que el
 * historial propone agregar. `guardar` es la única puerta de entrada, para
 * que el formulario de Movimientos y Ajustes guarden lo mismo.
 */
export function useConceptos() {
  const { conceptos, movimientos, crear } = useHogar();
  const hoy = hoyISO();

  const ordenados = useMemo(() => ordenarPorUso(conceptos, movimientos, hoy), [conceptos, movimientos, hoy]);
  const sugeridos = useMemo(() => sugerirConceptos(movimientos, conceptos, hoy), [movimientos, conceptos, hoy]);

  const guardar = useCallback(
    (c: Omit<ConceptoSugerido, "veces">) =>
      crear("conceptos", {
        nombre: c.nombre.trim().slice(0, 60),
        categoria: c.categoria,
        pagado_por: c.pagado_entre_dos ? null : c.pagado_por,
        pagado_entre_dos: c.pagado_entre_dos,
        compartido: c.compartido,
        monto: c.monto && c.monto > 0 ? c.monto : null,
        // Al final de la lista: el uso decide el orden visible, esto solo
        // desempata los que nadie ha usado todavía.
        orden: conceptos.length,
      }),
    [crear, conceptos.length],
  );

  return { conceptos: ordenados, sugeridos, guardar };
}
