import { useHogar } from "@/contexts/HogarContext";
import { useCategorias } from "@/hooks/useCategorias";

interface Props {
  /** Valor del vínculo: "cat:Mercado", "deuda:<id>" o "meta:<id>" (ver lib/vinculos). */
  valor: string;
  onCambio: (valor: string) => void;
  etiqueta: string;
  className?: string;
}

/**
 * La categoría de un gasto, con dos grupos más: la cuota de cada deuda y el
 * aporte a cada meta. Así una cuota o un aporte se etiquetan al anotarlos,
 * en el mismo lugar donde se elige la categoría, y "Pagos del mes" queda
 * solo con los fijos del hogar.
 *
 * Las deudas por nómina no aparecen: nunca pasan por la cuenta. Una deuda
 * saldada o una meta borrada siguen en la lista si este movimiento ya
 * apuntaba a ellas, para que el desplegable no pierda su valor.
 */
export function SelectorVinculo({ valor, onCambio, etiqueta, className }: Props) {
  const { deudas, metas } = useHogar();
  const { opciones } = useCategorias();

  const deudasVisibles = deudas.filter(
    (d) => (!d.descuento_nomina && Number(d.saldo) > 0.5) || valor === `deuda:${d.id}`,
  );
  // Si el valor llega sin prefijo (una categoría suelta), se muestra igual.
  const actual = valor.includes(":") ? valor : `cat:${valor}`;

  return (
    <select className={className} aria-label={etiqueta} value={actual} onChange={(e) => onCambio(e.target.value)}>
      <optgroup label="Categoría del presupuesto">
        {opciones.map((c) => (
          <option key={c.clave} value={`cat:${c.clave}`}>
            {c.nombre}
          </option>
        ))}
      </optgroup>
      {deudasVisibles.length > 0 && (
        <optgroup label="Cuota de deuda">
          {deudasVisibles.map((d) => (
            <option key={d.id} value={`deuda:${d.id}`}>
              Cuota · {d.nombre || "Deuda"}
            </option>
          ))}
        </optgroup>
      )}
      {metas.length > 0 && (
        <optgroup label="Aporte a meta">
          {metas.map((m) => (
            <option key={m.id} value={`meta:${m.id}`}>
              Aporte · {m.nombre || "Meta"}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}
