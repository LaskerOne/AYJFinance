import { useId, useState } from "react";
import { useMoneda } from "@/hooks/useMoneda";
import { porcentaje } from "@/lib/formato";
import css from "./charts.module.css";

export interface Columna {
  nombre: string;
  valor: number;
  /** Variable CSS del color, p. ej. "--cat-vivienda". */
  color: string;
}

interface Props {
  columnas: Columna[];
  /** Contra qué se calcula el porcentaje de cada columna (el ingreso). */
  total: number;
  etiqueta: string;
  alto?: number;
}

const W = 720;
const PAD = { arriba: 24, derecha: 8, abajo: 34, izquierda: 8 };

/**
 * Columnas verticales con neón: una por rubro, con su cifra encima y su
 * nombre debajo. La columna bajo el mouse se enciende y las demás se apagan
 * un poco, para leer una a la vez sin perder el conjunto. Toda la franja
 * vertical responde, no solo la barra: una columna baja también se alcanza.
 */
export function Columnas({ columnas, total, etiqueta, alto = 220 }: Props) {
  const { $, $corto } = useMoneda();
  const [foco, setFoco] = useState<number | null>(null);
  const idBrillo = useId();
  const visibles = columnas.filter((c) => c.valor > 0);
  if (visibles.length === 0) return null;

  const max = Math.max(...visibles.map((c) => c.valor)) * 1.12;
  const ancho = (W - PAD.izquierda - PAD.derecha) / visibles.length;
  const anchoBarra = Math.min(46, ancho * 0.58);
  const altoUtil = alto - PAD.arriba - PAD.abajo;
  const base = PAD.arriba + altoUtil;
  const recortar = (t: string) => (t.length > 11 ? `${t.slice(0, 10)}…` : t);

  return (
    <div className={css.marco}>
      <svg
        viewBox={`0 0 ${W} ${alto}`}
        className={css.svgPleno}
        role="img"
        aria-label={etiqueta}
        onMouseLeave={() => setFoco(null)}
      >
        <defs>
          {/* Vidrio: luz arriba, sombra abajo, igual que las barras de progreso. */}
          <linearGradient id={idBrillo} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff" stopOpacity="0.32" />
            <stop offset="45%" stopColor="#fff" stopOpacity="0" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.18" />
          </linearGradient>
        </defs>

        <line x1={PAD.izquierda} y1={base} x2={W - PAD.derecha} y2={base} stroke="var(--grid)" strokeWidth={1} />

        {visibles.map((c, i) => {
          const cx = PAD.izquierda + ancho * (i + 0.5);
          const h = Math.max(2, (c.valor / max) * altoUtil);
          const activo = foco === i;
          const apagado = foco !== null && !activo;
          return (
            <g
              key={c.nombre}
              className={css.columnaNeon}
              data-activo={activo}
              data-apagado={apagado}
              style={{ color: `var(${c.color})`, ["--i" as string]: String(i) }}
              onMouseEnter={() => setFoco(i)}
            >
              {/* La franja entera escucha el mouse. */}
              <rect x={cx - ancho / 2} y={PAD.arriba - 18} width={ancho} height={altoUtil + 18 + PAD.abajo} fill="transparent" />
              <g className={css.columnaCuerpo} style={{ transformOrigin: `${cx}px ${base}px` }}>
                <rect x={cx - anchoBarra / 2} y={base - h} width={anchoBarra} height={h} rx={6} fill={`var(${c.color})`} />
                <rect x={cx - anchoBarra / 2} y={base - h} width={anchoBarra} height={h} rx={6} fill={`url(#${idBrillo})`} />
              </g>
              <text
                x={cx}
                y={base - h - 7}
                textAnchor="middle"
                fontSize="11"
                fontWeight={600}
                fontFamily="var(--cifras)"
                fill="var(--ink)"
                className={css.columnaCifra}
              >
                {$corto(c.valor)}
              </text>
              <text x={cx} y={base + 16} textAnchor="middle" fontSize="10.5" fill="var(--ink-2)">
                {recortar(c.nombre)}
              </text>
              <text x={cx} y={base + 29} textAnchor="middle" fontSize="10" fontFamily="var(--cifras)" fill="var(--ink-3)">
                {porcentaje(total > 0 ? c.valor / total : 0)}
              </text>
            </g>
          );
        })}
      </svg>

      {foco !== null && visibles[foco] && (
        <div
          className={css.tip}
          style={{
            left: `${((PAD.izquierda + ancho * (foco + 0.5)) / W) * 100}%`,
            top: `${((base - Math.max(2, (visibles[foco].valor / max) * altoUtil)) / alto) * 100}%`,
          }}
          role="tooltip"
        >
          <span className={css.tipTitulo}>{visibles[foco].nombre}</span>
          <span className={css.tipDetalle}>
            {$(visibles[foco].valor)} · {porcentaje(total > 0 ? visibles[foco].valor / total : 0)} del ingreso
          </span>
        </div>
      )}
    </div>
  );
}
