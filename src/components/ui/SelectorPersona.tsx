import { useHogar } from "@/contexts/HogarContext";

interface Props {
  valor: string | null;
  onCambio: (usuarioId: string | null) => void;
  etiqueta: string;
  /** Texto de la opción compartida: cambia según la tabla. */
  textoComun?: string;
  className?: string;
  /** Solo donde tiene sentido que lo pagaran los dos (movimientos): si se
   *  pasa, aparece la opción "Ambos". `entreDos` dice si es el valor actual. */
  ambos?: { entreDos: boolean; onElegir: () => void };
}

const COMUN = "__comun__";
const AMBOS = "__ambos__";

/** A quién pertenece una fila: a ti, a tu pareja, o al bote común. */
export function SelectorPersona({
  valor,
  onCambio,
  etiqueta,
  textoComun = "Compartido",
  className,
  ambos,
}: Props) {
  const { perfiles, idA, nombreDe, ladoDe } = useHogar();
  const pareja = perfiles.find((p) => p.id !== idA);

  return (
    <select
      className={className}
      aria-label={etiqueta}
      data-lado={ladoDe(valor)}
      value={ambos?.entreDos ? AMBOS : (valor ?? COMUN)}
      onChange={(e) => {
        if (e.target.value === AMBOS) ambos?.onElegir();
        else onCambio(e.target.value === COMUN ? null : e.target.value);
      }}
    >
      <option value={COMUN}>{textoComun}</option>
      {idA && <option value={idA}>{nombreDe(idA)}</option>}
      {pareja && <option value={pareja.id}>{nombreDe(pareja.id)}</option>}
      {ambos && <option value={AMBOS}>Ambos</option>}
    </select>
  );
}
