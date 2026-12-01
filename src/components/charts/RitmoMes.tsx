import { useId, useRef, useState, type MouseEvent } from "react";
import { useMoneda } from "@/hooks/useMoneda";
import { ideal, type RitmoDelMes } from "@/lib/ritmo";
import css from "./charts.module.css";

const W = 720;
const PAD = { arriba: 22, derecha: 20, abajo: 26, izquierda: 52 };
/** Alto de la franja de barras diarias, abajo del área. */
const FRANJA = 0.32;

/**
 * El gasto del mes contra su ritmo: el eje cubre el mes entero, la diagonal
 * punteada es el ritmo parejo que llega justo al presupuesto, el área es lo
 * real hasta hoy (verde si va por debajo del ritmo, rojo si va por encima),
 * y una línea tenue proyecta el cierre. Abajo, una barra por día con lo que
 * se gastó ese día; se ilumina al pasar el mouse por su columna.
 */
export function RitmoMes({ ritmo, etiqueta, alto = 200 }: { ritmo: RitmoDelMes; etiqueta: string; alto?: number }) {
  const { $, $corto } = useMoneda();
  const svgRef = useRef<SVGSVGElement>(null);
  const [foco, setFoco] = useState<number | null>(null);
  const idGrad = useId();
  const idBarras = useId();

  const { dias, porDia, acumulado, hastaDia, presupuesto, proyeccion, diferencia } = ritmo;
  const llevan = acumulado[hastaDia - 1] ?? 0;
  const maxY = Math.max(1, presupuesto, llevan, proyeccion ?? 0) * 1.08;
  const maxDia = Math.max(1, ...porDia);

  const ancho = W - PAD.izquierda - PAD.derecha;
  const altoUtil = alto - PAD.arriba - PAD.abajo;
  // Día d (1..dias) en el centro de su columna.
  const paso = ancho / dias;
  const x = (dia: number) => PAD.izquierda + (dia - 0.5) * paso;
  const y = (v: number) => PAD.arriba + (1 - v / maxY) * altoUtil;
  const base = y(0);

  const tono = diferencia > 0 ? "--crit" : "--ok";
  const puntos = acumulado.map((v, i) => `${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`);
  const linea = puntos.length > 0 ? `M${x(0.5).toFixed(1)} ${base} L${puntos.join(" L")}` : "";
  const area = puntos.length > 0 ? `${linea} L${x(hastaDia).toFixed(1)} ${base} Z` : "";

  const alMover = (e: MouseEvent<SVGSVGElement>) => {
    const caja = svgRef.current?.getBoundingClientRect();
    if (!caja) return;
    const enVb = ((e.clientX - caja.left) / caja.width) * W;
    const dia = Math.floor((enVb - PAD.izquierda) / paso) + 1;
    setFoco(dia >= 1 && dia <= dias ? dia : null);
  };

  const enFoco = foco !== null && foco <= hastaDia;

  return (
    <div className={css.marco}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${alto}`}
        className={css.svgPleno}
        role="img"
        aria-label={etiqueta}
        onMouseMove={alMover}
        onMouseLeave={() => setFoco(null)}
      >
        <defs>
          <linearGradient id={idGrad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={`var(${tono})`} stopOpacity="0.38" />
            <stop offset="100%" stopColor={`var(${tono})`} stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={idBarras} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--a-ink)" stopOpacity="0.9" />
            <stop offset="100%" stopColor="var(--a-ink)" stopOpacity="0.25" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((f) => {
          const vy = y(maxY * f);
          return (
            <g key={f}>
              <line x1={PAD.izquierda} y1={vy} x2={W - PAD.derecha} y2={vy} stroke="var(--grid)" strokeWidth={1} />
              <text x={PAD.izquierda - 8} y={vy + 3.5} textAnchor="end" fontSize="10" fontFamily="var(--cifras)" fill="var(--ink-3)">
                {$corto(maxY * f)}
              </text>
            </g>
          );
        })}

        {[1, 8, 15, 22, dias].map((d) => (
          <text key={d} x={x(d)} y={alto - 8} textAnchor="middle" fontSize="10" fontFamily="var(--cifras)" fill="var(--ink-3)">
            {d}
          </text>
        ))}

        {/* Gasto de cada día: franja baja, para que no compita con el área. */}
        <g>
          {porDia.map((v, i) => {
            // Un fijo registrado con fecha futura (el arriendo del 8, anotado
            // el 1) no se dibuja hasta su día: la curva tampoco lo cuenta aún.
            if (v <= 0 || i + 1 > hastaDia) return null;
            const h = (v / maxDia) * altoUtil * FRANJA;
            return (
              <rect
                key={i}
                x={x(i + 1) - paso * 0.32}
                y={base - h}
                width={paso * 0.64}
                height={h}
                rx={2}
                fill={`url(#${idBarras})`}
                className={css.ritmoBarra}
                data-foco={foco === i + 1}
                style={{ color: "var(--a-ink)" }}
              />
            );
          })}
        </g>

        {presupuesto > 0 && (
          <g>
            <line
              x1={PAD.izquierda}
              y1={y(presupuesto)}
              x2={W - PAD.derecha}
              y2={y(presupuesto)}
              stroke="var(--ink)"
              strokeWidth={1.2}
              opacity={0.35}
            />
            <text x={W - PAD.derecha} y={y(presupuesto) - 6} textAnchor="end" fontSize="11.5" fontWeight={600} fontFamily="var(--display)" fill="var(--ink-2)">
              Presupuesto {$corto(presupuesto)}
            </text>
            {/* Ritmo parejo: de cero al presupuesto el último día. */}
            <line
              x1={x(0.5)}
              y1={base}
              x2={x(dias)}
              y2={y(presupuesto)}
              stroke="var(--ink-2)"
              strokeWidth={1.4}
              strokeDasharray="5 6"
              opacity={0.55}
            />
          </g>
        )}

        {area && <path d={area} fill={`url(#${idGrad})`} className={css.areaRelleno} />}
        {linea && (
          <path
            d={linea}
            fill="none"
            stroke={`var(${tono})`}
            strokeWidth={2.6}
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            className={`${css.traza} ${css.conGlow}`}
            style={{ color: `var(${tono})` }}
          />
        )}

        {proyeccion !== null && hastaDia < dias && (
          <line
            x1={x(hastaDia)}
            y1={y(llevan)}
            x2={x(dias)}
            y2={y(proyeccion)}
            stroke={`var(${tono})`}
            strokeWidth={1.6}
            strokeDasharray="2 5"
            strokeLinecap="round"
            opacity={0.7}
          />
        )}

        {hastaDia > 0 && (
          <g className={css.llegaTarde}>
            <circle cx={x(hastaDia)} cy={y(llevan)} r={5} fill="none" stroke={`var(${tono})`} strokeWidth={1.5} className={css.anillo} />
            <circle cx={x(hastaDia)} cy={y(llevan)} r={4.5} fill={`var(${tono})`} stroke="var(--surface)" strokeWidth={2} />
          </g>
        )}

        {foco !== null && (
          <g pointerEvents="none">
            <rect
              x={x(foco) - paso / 2}
              y={PAD.arriba}
              width={paso}
              height={altoUtil}
              fill="var(--ink)"
              opacity={0.05}
            />
            {enFoco && (
              <circle cx={x(foco)} cy={y(acumulado[foco - 1])} r={5} fill={`var(${tono})`} stroke="var(--surface)" strokeWidth={2} />
            )}
          </g>
        )}
      </svg>

      {foco !== null && (
        <div
          className={css.tip}
          style={{
            left: `${(x(foco) / W) * 100}%`,
            top: `${((enFoco ? y(acumulado[foco - 1]) : y(ideal(presupuesto, foco, dias))) / alto) * 100}%`,
          }}
          role="tooltip"
        >
          <span className={css.tipTitulo}>Día {foco}</span>
          {enFoco ? (
            <>
              <span className={css.tipDetalle}>Ese día: {$(porDia[foco - 1])}</span>
              <span className={css.tipDetalle}>Acumulado: {$(acumulado[foco - 1])}</span>
            </>
          ) : (
            <span className={css.tipDetalle}>Todavía no llega</span>
          )}
          {presupuesto > 0 && (
            <span className={css.tipDetalle}>Ritmo parejo: {$(ideal(presupuesto, foco, dias))}</span>
          )}
        </div>
      )}
    </div>
  );
}
