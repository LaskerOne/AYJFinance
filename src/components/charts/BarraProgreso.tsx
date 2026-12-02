interface Props {
  fraccion: number;
  color?: string;
  /** Posición 0–1 de la marca de objetivo, si aplica. */
  marca?: number;
  tituloMarca?: string;
  alto?: number;
  etiqueta: string;
  /** Brillo de neón en reposo, 0–1. Sin él, la barra solo brilla al pasar
   *  el mouse; con él, brilla sola en esa medida (y el mouse la enciende
   *  del todo). */
  brillo?: number;
  /** Late suavemente: para lo que ya pasó del límite. */
  pulso?: boolean;
}

/** Barra de avance con marca de objetivo opcional. */
export function BarraProgreso({
  fraccion,
  color = "--a",
  marca,
  tituloMarca,
  alto = 12,
  etiqueta,
  brillo,
  pulso = false,
}: Props) {
  const ancho = Math.max(0, Math.min(1, fraccion)) * 100;
  return (
    <div
      className="barra"
      data-pulso={pulso || undefined}
      data-brillo={brillo !== undefined || undefined}
      style={{
        height: `${alto}px`,
        ...(brillo !== undefined && { ["--brillo" as string]: Math.max(0, Math.min(1, brillo)).toFixed(3) }),
      }}
      role="progressbar"
      aria-label={etiqueta}
      aria-valuenow={Math.round(fraccion * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="fill"
        style={{ width: `${ancho.toFixed(2)}%`, background: `var(${color})`, color: `var(${color})` }}
      />
      {marca !== undefined && (
        <span className="marca" style={{ left: `${(marca * 100).toFixed(1)}%` }} title={tituloMarca} />
      )}
    </div>
  );
}
