import { useEffect } from "react";

const PREFIJO = "cuentas-de-dos:columnas:";
/** Ancho del borde que responde al arrastre, en píxeles. */
const BORDE = 8;
const MINIMO = 48;

/**
 * Columnas que se ensanchan arrastrando el borde derecho de su encabezado,
 * en todas las tablas `.datos` de la app. Doble clic en el borde la devuelve
 * a su ancho automático.
 *
 * Va por delegación en el documento, no tabla por tabla: así ninguna pantalla
 * tiene que cambiar su marcado, y una tabla nueva queda ajustable sola. No
 * agrega nodos dentro de lo que pinta React (el borde es un ::after de CSS);
 * solo escribe el ancho en el estilo del <th>.
 *
 * El ancho se recuerda por tipo de tabla: la clave son los títulos de sus
 * columnas, que no cambian aunque la tabla aparezca o desaparezca de la
 * pantalla según los datos (un índice sí cambiaría).
 */
export function useColumnasAjustables() {
  useEffect(() => {
    const clave = (tabla: HTMLTableElement) =>
      PREFIJO +
      [...tabla.querySelectorAll("thead th")]
        .map((th) => (th.textContent ?? "").trim())
        .join("|");

    const leer = (tabla: HTMLTableElement): Record<string, number> => {
      try {
        return JSON.parse(localStorage.getItem(clave(tabla)) ?? "{}") as Record<string, number>;
      } catch {
        return {};
      }
    };

    const guardar = (tabla: HTMLTableElement, anchos: Record<string, number>) => {
      try {
        if (Object.keys(anchos).length === 0) localStorage.removeItem(clave(tabla));
        else localStorage.setItem(clave(tabla), JSON.stringify(anchos));
      } catch {
        // Sin almacenamiento, el ancho dura lo que dure la visita.
      }
    };

    const fijar = (th: HTMLTableCellElement, ancho: number | null) => {
      th.style.width = ancho === null ? "" : `${ancho}px`;
      th.style.minWidth = ancho === null ? "" : `${ancho}px`;
    };

    // Los anchos guardados se aplican a cada tabla que aparezca.
    const aplicar = () => {
      for (const tabla of document.querySelectorAll<HTMLTableElement>("table.datos")) {
        const anchos = leer(tabla);
        tabla.querySelectorAll<HTMLTableCellElement>("thead th").forEach((th, i) => {
          if (anchos[i] && th.style.width !== `${anchos[i]}px`) fijar(th, anchos[i]);
        });
      }
    };

    const enElBorde = (e: MouseEvent | PointerEvent) => {
      const th = (e.target as HTMLElement | null)?.closest?.("table.datos thead th") as HTMLTableCellElement | null;
      if (!th) return null;
      const caja = th.getBoundingClientRect();
      return caja.right - e.clientX <= BORDE ? th : null;
    };

    const alPresionar = (e: PointerEvent) => {
      const th = enElBorde(e);
      if (!th || e.button !== 0) return;
      e.preventDefault();
      const tabla = th.closest("table") as HTMLTableElement;
      const indice = [...(th.parentElement?.children ?? [])].indexOf(th);
      const inicioX = e.clientX;
      const inicioAncho = th.getBoundingClientRect().width;
      document.body.classList.add("ajustandoColumna");

      // Las tablas del mismo tipo (las semanas del detalle del mes, por
      // ejemplo) se ensanchan juntas, para que las columnas queden alineadas.
      const k = clave(tabla);
      const hermanas = [...document.querySelectorAll<HTMLTableElement>("table.datos")].filter((t) => clave(t) === k);
      const mover = (ev: PointerEvent) => {
        const ancho = Math.max(MINIMO, Math.round(inicioAncho + ev.clientX - inicioX));
        for (const t of hermanas) {
          const celda = t.querySelectorAll<HTMLTableCellElement>("thead th")[indice];
          if (celda) fijar(celda, ancho);
        }
      };
      const soltar = () => {
        document.removeEventListener("pointermove", mover);
        document.removeEventListener("pointerup", soltar);
        document.body.classList.remove("ajustandoColumna");
        const anchos = leer(tabla);
        anchos[indice] = Math.round(th.getBoundingClientRect().width);
        guardar(tabla, anchos);
      };
      document.addEventListener("pointermove", mover);
      document.addEventListener("pointerup", soltar);
    };

    const alDobleClic = (e: MouseEvent) => {
      const th = enElBorde(e);
      if (!th) return;
      const tabla = th.closest("table") as HTMLTableElement;
      const indice = [...(th.parentElement?.children ?? [])].indexOf(th);
      const k = clave(tabla);
      for (const t of document.querySelectorAll<HTMLTableElement>("table.datos")) {
        const celda = clave(t) === k ? t.querySelectorAll<HTMLTableCellElement>("thead th")[indice] : undefined;
        if (celda) fijar(celda, null);
      }
      const anchos = leer(tabla);
      delete anchos[indice];
      guardar(tabla, anchos);
    };

    // Las tablas entran y salen con los datos y la navegación: se reaplica
    // en el siguiente cuadro, una sola vez por tanda de cambios.
    let pendiente = 0;
    const observador = new MutationObserver(() => {
      if (pendiente) return;
      pendiente = requestAnimationFrame(() => {
        pendiente = 0;
        aplicar();
      });
    });
    observador.observe(document.body, { childList: true, subtree: true });
    aplicar();

    document.addEventListener("pointerdown", alPresionar);
    document.addEventListener("dblclick", alDobleClic);
    return () => {
      observador.disconnect();
      cancelAnimationFrame(pendiente);
      document.removeEventListener("pointerdown", alPresionar);
      document.removeEventListener("dblclick", alDobleClic);
    };
  }, []);
}
