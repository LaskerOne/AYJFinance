import { useHogar } from "@/contexts/HogarContext";
import { Link } from "react-router-dom";
import { porcentaje } from "@/lib/formato";
import { rentabilidadObjetivo } from "@/lib/sugerencias";
import { Oraculo } from "./components/Oraculo";
import css from "./Sugerencias.module.css";

export function Sugerencias() {
  const { deudas } = useHogar();
  const objetivo = rentabilidadObjetivo(deudas);
  const hayDeuda = deudas.some((d) => Number(d.saldo) > 0);

  return (
    <>
      <Oraculo />

      {hayDeuda && (
        <section className="panel">
          <header>
            <div>
              <h2>El listón de su ahorro</h2>
              <p className="nota">
                Cuánto tendría que rendir una alternativa para que convenga más que abonar a la
                deuda.
              </p>
            </div>
          </header>

          <div className={css.liston}>
            <span className={css.listonNumero}>{porcentaje(objetivo / 100)}</span>
            <span className={css.listonTexto}>efectivo anual</span>
          </div>

          <p className={css.listonNota}>
            Es la tasa de su deuda más cara. Abonar a esa deuda produce ese rendimiento{" "}
            <b>garantizado y libre de impuestos</b>: no hay riesgo de mercado ni retención, porque
            no es una ganancia sino un costo que dejan de pagar. Cualquier producto de ahorro que
            rinda menos les deja en desventaja mientras esa deuda siga viva.
          </p>

          <p className={css.descargo}>
            Esta aplicación no recomienda productos ni entidades: hace la cuenta con sus datos.
            Comparar alternativas concretas de inversión es una conversación con un asesor
            licenciado, que pueda mirar su perfil de riesgo, su horizonte y su situación
            tributaria.
          </p>
        </section>
      )}

      {hayDeuda && (
        <section className="panel">
          <header>
            <div>
              <h2>Ensayar un abono</h2>
              <p className="nota">
                El ensayo de abonos ahora vive en Deudas, en «¿Cuánto abonar a capital?», junto a
                la propuesta del oráculo: ahí se mueve la barra y, si convence, se usa con un clic.
              </p>
            </div>
          </header>
          <Link to="/deudas" className="pill">
            Ir a ensayar en Deudas →
          </Link>
        </section>
      )}
    </>
  );
}
