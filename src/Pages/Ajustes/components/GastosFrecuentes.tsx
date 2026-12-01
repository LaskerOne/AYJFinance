import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { CampoMoneda } from "@/components/ui/CampoMoneda";
import { SelectorPersona } from "@/components/ui/SelectorPersona";
import { useHogar } from "@/contexts/HogarContext";
import { useCategorias } from "@/hooks/useCategorias";
import { useConceptos } from "@/hooks/useConceptos";
import { useMoneda } from "@/hooks/useMoneda";
import { yaEsFrecuente } from "@/lib/conceptos";
import type { Categoria } from "@/models/dominio";
import css from "../Ajustes.module.css";

/**
 * El maestro de gastos frecuentes: los de siempre, con su categoría, quién
 * los paga y si van al bote. En Movimientos aparecen como atajos; aquí se
 * crean, se corrigen y se borran, y el historial propone los que faltan.
 */
export function GastosFrecuentes() {
  const { editar, borrar, idA } = useHogar();
  const { conceptos, sugeridos, guardar } = useConceptos();
  const { opciones, etiqueta } = useCategorias();
  const { $ } = useMoneda();
  const seccion = useRef<HTMLElement>(null);
  const { hash } = useLocation();

  // El enlace "Administrar" de Movimientos llega con #frecuentes: el router
  // no baja solo hasta un ancla, así que se hace aquí.
  useEffect(() => {
    if (hash === "#frecuentes") seccion.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hash]);

  const [nuevo, setNuevo] = useState({ nombre: "", categoria: "Otros" as Categoria });
  const repetido = yaEsFrecuente(nuevo.nombre, conceptos);

  const agregar = async (e: FormEvent) => {
    e.preventDefault();
    if (!nuevo.nombre.trim() || repetido) return;
    const ok = await guardar({
      nombre: nuevo.nombre,
      categoria: nuevo.categoria,
      pagado_por: idA,
      pagado_entre_dos: false,
      compartido: false,
      monto: null,
    });
    if (ok) setNuevo({ nombre: "", categoria: nuevo.categoria });
  };

  const agregarSugeridos = async () => {
    for (const s of sugeridos) await guardar(s);
  };

  return (
    <section className="panel" id="frecuentes" ref={seccion}>
      <header>
        <div>
          <h2>Gastos frecuentes</h2>
          <p className="nota">
            Los de siempre, con su categoría y quién los paga. En Movimientos aparecen como atajos:
            un toque llena el formulario y queda solo el monto. Así se escriben siempre igual y
            Hábitos los cuenta bien.
          </p>
        </div>
      </header>

      {conceptos.length > 0 && (
        <div className="tablaScroll">
          <table className="datos" style={{ minWidth: 640 }}>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Categoría</th>
                <th>Lo paga</th>
                <th title="Si va al bote común">Bote</th>
                <th className="r" title="Si casi siempre cuesta lo mismo; vacío = se escribe cada vez">
                  Monto de costumbre
                </th>
                <th />
              </tr>
            </thead>
            <tbody>
              {conceptos.map((c) => (
                <tr key={c.id}>
                  <td>
                    <input
                      key={c.nombre}
                      aria-label="Nombre del frecuente"
                      defaultValue={c.nombre}
                      maxLength={60}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v && v !== c.nombre) void editar("conceptos", c.id, { nombre: v });
                        else e.target.value = c.nombre;
                      }}
                    />
                  </td>
                  <td>
                    <select
                      aria-label={`Categoría de ${c.nombre}`}
                      value={c.categoria}
                      onChange={(e) => void editar("conceptos", c.id, { categoria: e.target.value })}
                    >
                      {opciones.map((o) => (
                        <option key={o.clave} value={o.clave}>
                          {o.nombre}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <SelectorPersona
                      valor={c.pagado_por}
                      etiqueta={`Quién paga ${c.nombre}`}
                      textoComun="Sin especificar"
                      onCambio={(v) =>
                        void editar("conceptos", c.id, {
                          pagado_por: v,
                          ...(c.pagado_entre_dos ? { pagado_entre_dos: false } : {}),
                        })
                      }
                      ambos={{
                        entreDos: c.pagado_entre_dos,
                        onElegir: () =>
                          void editar("conceptos", c.id, { pagado_por: null, pagado_entre_dos: true }),
                      }}
                    />
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <input
                      type="checkbox"
                      aria-label={`${c.nombre} va al bote común`}
                      checked={c.compartido}
                      onChange={(e) => void editar("conceptos", c.id, { compartido: e.target.checked })}
                      style={{ width: "auto", accentColor: "var(--a)" }}
                    />
                  </td>
                  <td className="r">
                    <CampoMoneda
                      valor={Number(c.monto ?? 0)}
                      etiqueta={`Monto de costumbre de ${c.nombre}`}
                      onCambio={(v) => void editar("conceptos", c.id, { monto: v > 0 ? v : null })}
                    />
                  </td>
                  <td>
                    <button
                      className="borrar"
                      aria-label={`Quitar ${c.nombre} de los frecuentes`}
                      title="Lo quita de los atajos; lo ya anotado no cambia"
                      onClick={() => void borrar("conceptos", c.id)}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form className={css.frecuenteNuevo} onSubmit={(e) => void agregar(e)}>
        <input
          className="campo"
          placeholder="Gasolina moto, pasajes, almuerzo…"
          aria-label="Nombre del nuevo frecuente"
          maxLength={60}
          value={nuevo.nombre}
          onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })}
        />
        <select
          className="campo"
          aria-label="Categoría del nuevo frecuente"
          value={nuevo.categoria}
          onChange={(e) => setNuevo({ ...nuevo, categoria: e.target.value as Categoria })}
        >
          {opciones.map((o) => (
            <option key={o.clave} value={o.clave}>
              {o.nombre}
            </option>
          ))}
        </select>
        <button className="pill" type="submit" disabled={!nuevo.nombre.trim() || repetido}>
          Agregar
        </button>
        {repetido && <span className={css.frecuenteAviso}>Ya está entre los frecuentes.</span>}
      </form>

      {sugeridos.length > 0 && (
        <div className={css.sugeridos}>
          <div className={css.sugeridosCabeza}>
            <span className="eyebrow">Lo que anotan seguido</span>
            {sugeridos.length > 1 && (
              <button className="pill ghost" onClick={() => void agregarSugeridos()}>
                Agregar los {sugeridos.length}
              </button>
            )}
          </div>
          <ul className={css.sugeridosLista}>
            {sugeridos.map((s) => (
              <li key={s.nombre}>
                <span>
                  <b>{s.nombre}</b>
                  <small>
                    {etiqueta(s.categoria)} · {s.veces} veces en 90 días
                    {s.monto ? ` · casi siempre ${$(s.monto)}` : ""}
                  </small>
                </span>
                <button className="pill ghost" onClick={() => void guardar(s)}>
                  Agregar
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
