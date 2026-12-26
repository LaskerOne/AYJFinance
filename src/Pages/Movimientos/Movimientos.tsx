import { useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Cifra } from "@/components/ui/Cifra";
import { RitmoMes } from "@/components/charts/RitmoMes";
import { Estado, Etiqueta } from "@/components/ui/Etiqueta";
import { CampoMoneda } from "@/components/ui/CampoMoneda";
import { SelectorPersona } from "@/components/ui/SelectorPersona";
import { useHogar } from "@/contexts/HogarContext";
import { useCuotasDelMes } from "@/hooks/useFijosDelMes";
import { useMesEnCifras } from "@/hooks/useMesEnCifras";
import { useMoneda } from "@/hooks/useMoneda";
import { useCategorias } from "@/hooks/useCategorias";
import { useConceptos } from "@/hooks/useConceptos";
import { esGastoCorriente, esGastoExtraordinario, gastoMensual, totalesPorClase } from "@/lib/calculos";
import { categoriaSugerida } from "@/lib/categorizar";
import { yaEsFrecuente } from "@/lib/conceptos";
import { cambiosAlVincular, leerVinculo, valorDeVinculo, vinculoDe } from "@/lib/vinculos";
import { atribuidoAOtroMes, ingresoDeOtroMes, mesContable, mesSiguiente } from "@/lib/contable";
import { EnlaceEditar } from "@/components/ui/EnlaceEditar";
import { aNumero, fechaCorta, hoyISO, nombrePeriodo } from "@/lib/formato";
import {
  CATEGORIAS,
  CATEGORIAS_INGRESO,
  type ClaseMovimiento,
  type Movimiento,
} from "@/models/dominio";
import {
  ComparativaPresupuesto,
  type LineaComparativa,
} from "./components/ComparativaPresupuesto";
import { LiquidacionBote } from "./components/LiquidacionBote";
import { FijosDelMes } from "./components/FijosDelMes";
import { SelectorVinculo } from "./components/SelectorVinculo";
import { PlanQuincenas } from "./components/PlanQuincenas";
import css from "./Movimientos.module.css";

function mesDe(iso: string): string {
  return iso.slice(0, 7);
}

function desplazarMes(mes: string, delta: number): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(a, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Lunes de la semana a la que pertenece la fecha. */
function inicioSemana(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Una fecha que vale la pena guardar: completa y de este siglo. */
function esFechaCompleta(iso: string): boolean {
  const anio = Number(iso.slice(0, 4));
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && anio >= 2000 && anio < 2100;
}

function sumarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function Movimientos() {
  const { gastos, deudas, metas, crear, editar, borrar, ladoDe, idA, hogar, reglas } = useHogar();
  const corte = hogar?.corte_ingresos ?? null;
  const { $ } = useMoneda();
  const { etiqueta: etiquetaCategoria } = useCategorias();
  const { conceptos, sugeridos, guardar: guardarConcepto } = useConceptos();
  const campoMonto = useRef<HTMLInputElement>(null);

  const [mes, setMes] = useState(() => mesDe(hoyISO()));
  const [nuevo, setNuevo] = useState(() => ({
    fecha: hoyISO(),
    concepto: "",
    categoria: "Mercado" as string,
    monto: 0,
    clase: "gasto" as ClaseMovimiento,
    pagado_por: idA,
    pagado_entre_dos: false,
    // Sin marcar por defecto: marcar algo como del bote común por descuido
    // desvía el reparto entre los dos sin que nadie lo note.
    compartido: false,
    extraordinario: false,
  }));
  // Mientras no toquen la categoría a mano, el oráculo la propone desde el
  // concepto: las reglas aprendidas primero, las etiquetas de hábito después.
  const [categoriaManual, setCategoriaManual] = useState(false);
  const [sugerencia, setSugerencia] = useState("");
  const alEscribirConcepto = (concepto: string) => {
    if (categoriaManual || nuevo.clase !== "gasto") {
      setNuevo((n) => ({ ...n, concepto }));
      return;
    }
    const sug = categoriaSugerida(concepto, reglas);
    setSugerencia(sug ? (sug.razon === "etiqueta" ? `El oráculo la puso por «${sug.etiqueta}»` : "El oráculo la puso por una regla aprendida") : "");
    setNuevo((n) => ({ ...n, concepto, categoria: sug ? sug.categoria : n.categoria }));
  };

  // Un frecuente llena todo menos lo que cambia cada vez (fecha y, si no
  // tiene monto de costumbre, el monto), y deja el cursor en el monto.
  // Si el monto lo puso otro atajo, se borra: pasar de «Pasajes» a «Arepas»
  // no puede dejar el precio del pasaje. El que escribieron a mano se queda.
  const montoDeAtajo = useRef(false);
  const usarConcepto = (c: (typeof conceptos)[number]) => {
    const conservar = !montoDeAtajo.current;
    montoDeAtajo.current = Boolean(c.monto);
    setNuevo((n) => ({
      ...n,
      clase: "gasto",
      concepto: c.nombre,
      categoria: c.categoria,
      pagado_por: c.pagado_entre_dos ? null : c.pagado_por,
      pagado_entre_dos: c.pagado_entre_dos,
      compartido: c.compartido,
      monto: c.monto ? Number(c.monto) : conservar ? n.monto : 0,
    }));
    // La categoría la puso el atajo, no la mano: si después editan el
    // concepto, el oráculo vuelve a proponerla como con cualquier texto.
    setCategoriaManual(false);
    setSugerencia("");
    campoMonto.current?.focus();
  };
  const puedeGuardarFrecuente =
    nuevo.clase === "gasto" &&
    leerVinculo(nuevo.categoria).tipo === "categoria" &&
    nuevo.concepto.trim() !== "" &&
    !yaEsFrecuente(nuevo.concepto, conceptos);
  const [frecuenteGuardado, setFrecuenteGuardado] = useState("");
  const guardarComoFrecuente = async () => {
    const ok = await guardarConcepto({
      nombre: nuevo.concepto,
      categoria: (leerVinculo(nuevo.categoria) as { categoria: string }).categoria as (typeof conceptos)[number]["categoria"],
      pagado_por: nuevo.pagado_por,
      pagado_entre_dos: nuevo.pagado_entre_dos,
      compartido: nuevo.compartido,
      // El monto de hoy no se vuelve costumbre: se fija en Ajustes si aplica.
      monto: null,
    });
    if (ok) setFrecuenteGuardado(nuevo.concepto.trim());
  };

  // Por mes contable: con el corte activo, el pago de fin de mes aparece en
  // el mes siguiente, que es el que de verdad paga.
  const { delMes, totales: totalesMes, ritmo, ingreso: ingresoVsPlan } = useMesEnCifras(mes);

  // El mes entero de corrido se vuelve denso: se agrupa por semanas y cada
  // una se abre o cierra. Qué está abierto lo decide el usuario; de arranque,
  // solo la semana más reciente.
  const [abiertas, setAbiertas] = useState<Record<string, boolean>>({});
  const semanas = useMemo(() => {
    const mapa = new Map<string, typeof delMes>();
    for (const m of delMes) {
      const clave = inicioSemana(m.fecha);
      const lista = mapa.get(clave);
      if (lista) lista.push(m);
      else mapa.set(clave, [m]);
    }
    return [...mapa.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [delMes]);

  const ingresosMes = totalesMes.ingresos;
  const gastosMes = totalesMes.gastos;

  // Lo puntual se aparta: el presupuesto describe lo que se repite, y
  // mezclarlo con una compra grande hace ver mal un mes que estaba bien.
  const extraordinarios = useMemo(() => delMes.filter(esGastoExtraordinario), [delMes]);
  const totalExtraordinario = totalesMes.extraordinarios;
  const gastosCorrientes = totalesMes.corrientes;

  const comparativa: LineaComparativa[] = useMemo(() => {
    const filas = CATEGORIAS.map((categoria) => ({
      categoria,
      presupuesto: gastos
        .filter((g) => g.categoria === categoria)
        .reduce((s, g) => s + gastoMensual(g), 0),
      ejecutado: delMes
        .filter(
          (m) => esGastoCorriente(m) && m.categoria === categoria,
        )
        .reduce((s, m) => s + Number(m.monto), 0),
    }));
    return filas
      .filter((f) => f.presupuesto > 0 || f.ejecutado > 0)
      .sort((a, b) => b.ejecutado - a.ejecutado);
  }, [gastos, delMes]);

  const presupuestoTotal = comparativa.reduce((s, c) => s + c.presupuesto, 0);
  const desviacion = gastosCorrientes - presupuestoTotal;
  const balanceMes = ingresosMes - gastosMes;
  // Por separado, porque sin estas dos pistas el balance no coincide con la
  // cuenta que uno hace a mano: sumar las quincenas con fecha del mes y
  // restar todo lo que se pagó, cuotas incluidas.
  const ingresoAdelantado = useMemo(() => ingresoDeOtroMes(delMes, corte), [delMes, corte]);
  const cuotasMes = useCuotasDelMes(mes);
  const cuotasSinRegistrar = cuotasMes.filter((c) => !c.registrado).reduce((s, c) => s + c.monto, 0);

  // Cambiar la etiqueta de un gasto ya anotado: de categoría a cuota, de una
  // meta a otra, o de vuelta a categoría. Lo que la etiqueta anterior le hizo
  // a su deuda o meta se deshace y se aplica lo de la nueva.
  const revincular = async (m: Movimiento, valor: string) => {
    const c = cambiosAlVincular(m, leerVinculo(valor), deudas, metas);
    const ok = await editar("movimientos", m.id, c.movimiento);
    if (!ok) return;
    for (const d of c.deudas) await editar("deudas", d.id, { saldo: d.saldo });
    for (const x of c.metas) await editar("metas", x.id, { acumulado: x.acumulado });
  };

  // Borrar una cuota devuelve al saldo de su deuda lo que le había bajado;
  // borrar un aporte le quita a la meta lo que le había sumado.
  const borrarMovimiento = async (m: Movimiento) => {
    const ok = await borrar("movimientos", m.id);
    if (!ok) return;
    const d = m.deuda_id ? deudas.find((x) => x.id === m.deuda_id) : undefined;
    if (d && Number(m.capital) > 0) {
      await editar("deudas", d.id, { saldo: Number(d.saldo) + Number(m.capital) });
    }
    const meta = m.meta_id ? metas.find((x) => x.id === m.meta_id) : undefined;
    if (meta) {
      await editar("metas", meta.id, { acumulado: Math.max(0, Number(meta.acumulado) - Number(m.monto)) });
    }
  };

  const agregar = async (e: FormEvent) => {
    e.preventDefault();
    if (nuevo.monto <= 0) return;
    const entreDos = nuevo.pagado_entre_dos && nuevo.clase !== "transferencia";
    // Un gasto puede ir a una categoría, a la cuota de una deuda o al aporte
    // de una meta; lib/vinculos dice qué guardar y qué cambia en la deuda o
    // la meta. Un ingreso solo tiene su fuente.
    const vinculo = nuevo.clase === "gasto" ? leerVinculo(nuevo.categoria) : null;
    const cambios = vinculo
      ? cambiosAlVincular({ categoria: "Otros", monto: nuevo.monto }, vinculo, deudas, metas)
      : null;
    const guardado = await crear("movimientos", {
      fecha: nuevo.fecha,
      concepto: nuevo.concepto.trim() || "Sin descripción",
      categoria: cambios ? cambios.movimiento.categoria : nuevo.categoria,
      ...(cambios?.movimiento.deuda_id ? { deuda_id: cambios.movimiento.deuda_id, capital: cambios.movimiento.capital } : {}),
      ...(cambios?.movimiento.meta_id ? { meta_id: cambios.movimiento.meta_id } : {}),
      monto: nuevo.monto,
      clase: nuevo.clase,
      pagado_por: entreDos ? null : nuevo.pagado_por,
      // Solo viaja cuando aplica: el resto de movimientos queda igual que
      // antes de la migración 0019.
      ...(entreDos ? { pagado_entre_dos: true } : {}),
      compartido: nuevo.compartido,
      extraordinario: nuevo.clase === "gasto" && nuevo.extraordinario,
      origen: "manual",
    });
    // Si la base lo rechazó, el formulario se queda lleno para reintentar; el
    // motivo ya lo muestra el aviso de error del Layout.
    if (!guardado) return;
    // Solo después de que la base aceptó el movimiento se toca la deuda o la
    // meta: si el registro falla, nada queda descontado ni sumado.
    for (const d of cambios?.deudas ?? []) await editar("deudas", d.id, { saldo: d.saldo });
    for (const m of cambios?.metas ?? []) await editar("metas", m.id, { acumulado: m.acumulado });
    // También vuelven a cero la casilla del bote y la etiqueta de cuota o
    // aporte: que queden pegadas de un movimiento al siguiente es justo como
    // se marcan cosas sin querer.
    setNuevo((n) => ({
      ...n,
      concepto: "",
      monto: 0,
      compartido: false,
      extraordinario: false,
      categoria: vinculo && vinculo.tipo !== "categoria" ? "Mercado" : n.categoria,
    }));
    montoDeAtajo.current = false;
    setCategoriaManual(false);
    setSugerencia("");
    setMes(mesDe(nuevo.fecha));
  };

  return (
    <>
      <section className="panel hero heroGrid">
        <div className="heroCifras">
          <div className={css.navegaMes}>
            <button className="pill" onClick={() => setMes(desplazarMes(mes, -1))} aria-label="Mes anterior">
              ←
            </button>
            <span className={css.mesActual}>{nombrePeriodo(`${mes}-01`)}</span>
            <button
              className="pill"
              onClick={() => setMes(desplazarMes(mes, 1))}
              aria-label="Mes siguiente"
              disabled={mes >= (corte ? mesSiguiente(mesDe(hoyISO())) : mesDe(hoyISO()))}
            >
              →
            </button>
          </div>
          <span className="eyebrow">Balance del mes</span>
          <span className={`heroNumero ${balanceMes >= 0 ? "heroPos" : "heroNeg"}`}>
            <Cifra valor={balanceMes} formato={$} />
          </span>
          <dl className={css.desglose}>
            <dt>Entró</dt>
            <dd className="num">{$(ingresosMes)}</dd>
            {ingresoVsPlan.plan > 0 && (
              <>
                <dt className={css.desgloseSub}>presupuestado</dt>
                <dd className={`num ${css.desgloseSub}`}>{$(ingresoVsPlan.plan)}</dd>
              </>
            )}
            <dt>Salió</dt>
            <dd className="num">−{$(gastosMes)}</dd>
            {totalesMes.cuotas > 0 && (
              <>
                <dt className={css.desgloseSub}>de eso, cuotas de deudas</dt>
                <dd className={`num ${css.desgloseSub}`}>{$(totalesMes.cuotas)}</dd>
              </>
            )}
            {totalesMes.aportes > 0 && (
              <>
                <dt className={css.desgloseSub}>de eso, a metas (ahorro)</dt>
                <dd className={`num ${css.desgloseSub}`}>{$(totalesMes.aportes)}</dd>
              </>
            )}
          </dl>
          <span className={css.desglosePistas}>
            {ingresoAdelantado > 0 && (
              <span>
                Lo que entró incluye {$(ingresoAdelantado)} con fecha de{" "}
                {nombrePeriodo(`${desplazarMes(mes, -1)}-01`).split(" ")[0]}: el pago de fin de mes
                cuenta para el mes que paga.
              </span>
            )}
            {ingresoVsPlan.plan > 0 && Math.abs(ingresoVsPlan.diferencia) >= 1000 && (
              <span>
                {ingresoVsPlan.diferencia < 0
                  ? ingresoVsPlan.enCurso
                    ? `Faltan ${$(-ingresoVsPlan.diferencia)} para el ingreso presupuestado: puede que aún no haya llegado todo.`
                    : `Entraron ${$(-ingresoVsPlan.diferencia)} menos de lo presupuestado. Si el salario cambió, ajústenlo en Presupuesto.`
                  : `Entraron ${$(ingresoVsPlan.diferencia)} más de lo presupuestado.`}
              </span>
            )}
            {cuotasSinRegistrar > 0 && (
              <span>
                Faltan {$(cuotasSinRegistrar)} en cuotas por anotar: al anotarlas, elijan la deuda en
                «Categoría» y bajan solas el saldo.
              </span>
            )}
          </span>
          <div className="heroChips">
            <Estado tono={desviacion > 0 ? "crit" : "ok"}>
              {desviacion >= 0 ? "+" : "−"}
              {$(Math.abs(desviacion)).replace("−", "")} contra el presupuesto
            </Estado>
            {totalExtraordinario > 0 && (
              <Estado tono="neutro">{$(totalExtraordinario)} extraordinarios aparte</Estado>
            )}
          </div>
        </div>
        <div className="heroGrafico">
          <span className="eyebrow">Ritmo del gasto corriente</span>
          <RitmoMes
            ritmo={ritmo}
            etiqueta={`Gasto corriente de ${nombrePeriodo(`${mes}-01`)} día a día contra el ritmo del presupuesto`}
            alto={200}
          />
          {ritmo.hastaDia > 0 && presupuestoTotal > 0 && (
            <div className="heroChips">
              <Estado tono={ritmo.diferencia > 0 ? "warn" : "ok"}>
                {$(Math.abs(ritmo.diferencia))} {ritmo.diferencia > 0 ? "por encima" : "por debajo"} del ritmo
              </Estado>
              {ritmo.proyeccion !== null && (
                <Estado tono={ritmo.proyeccion > presupuestoTotal ? "crit" : "neutro"}>
                  A este ritmo cierran en {$(ritmo.proyeccion)}
                </Estado>
              )}
            </div>
          )}
        </div>
      </section>

      <FijosDelMes mes={mes} />

      <PlanQuincenas mes={mes} />

      <section className="panel">
        <header>
          <div>
            <h2>Anotar un movimiento</h2>
            <p className="nota">Lo que acaban de pagar, mientras lo tienen fresco.</p>
          </div>
        </header>

        {conceptos.length > 0 ? (
          <div className={css.frecuentes} role="group" aria-label="Gastos frecuentes">
            {conceptos.slice(0, 12).map((c) => (
              <button
                key={c.id}
                type="button"
                className={css.frecuente}
                data-activo={nuevo.concepto === c.nombre}
                onClick={() => usarConcepto(c)}
                title={`${etiquetaCategoria(c.categoria)}${c.monto ? ` · ${$(Number(c.monto))}` : ""}`}
              >
                {c.nombre}
              </button>
            ))}
            <Link to="/ajustes#frecuentes" className={css.frecuentesAdministrar}>
              {conceptos.length > 12 ? `Ver los ${conceptos.length}` : "Administrar"}
            </Link>
          </div>
        ) : (
          sugeridos.length > 0 && (
            <p className={css.frecuentesPista}>
              Anotan seguido {sugeridos.slice(0, 3).map((s) => `«${s.nombre}»`).join(", ")}
              {sugeridos.length > 3 ? " y más" : ""}.{" "}
              <Link to="/ajustes#frecuentes">Guárdenlos como frecuentes</Link> y se anotan con un
              toque.
            </p>
          )
        )}

        <form className={css.formulario} onSubmit={(e) => void agregar(e)}>
          <label className={css.campo}>
            <span className="eyebrow">Fecha</span>
            <input
              className="campo"
              type="date"
              value={nuevo.fecha}
              max={hoyISO()}
              onChange={(e) => setNuevo({ ...nuevo, fecha: e.target.value })}
            />
          </label>

          <label className={`${css.campo} ${css.ancho}`}>
            <span className="eyebrow">Concepto</span>
            <input
              className="campo"
              placeholder="Mercado de la semana"
              value={nuevo.concepto}
              onChange={(e) => alEscribirConcepto(e.target.value)}
            />
          </label>

          <label className={css.campo}>
            <span className="eyebrow">{nuevo.clase === "ingreso" ? "Fuente" : "Categoría"}</span>
            {nuevo.clase === "ingreso" ? (
              <select
                className="campo"
                value={nuevo.categoria}
                onChange={(e) => {
                  setCategoriaManual(true);
                  setSugerencia("");
                  setNuevo({ ...nuevo, categoria: e.target.value });
                }}
              >
                {CATEGORIAS_INGRESO.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            ) : (
              <SelectorVinculo
                className="campo"
                etiqueta="Categoría, cuota o aporte"
                valor={nuevo.categoria}
                onCambio={(v) => {
                  setCategoriaManual(true);
                  setSugerencia("");
                  setNuevo({ ...nuevo, categoria: v });
                }}
              />
            )}
            {sugerencia && <small className={css.sugerenciaCategoria}>{sugerencia}</small>}
          </label>

          <label className={css.campo}>
            <span className="eyebrow">Tipo</span>
            <select
              className="campo"
              value={nuevo.clase}
              onChange={(e) => {
                // Al cambiar de tipo, la categoría anterior deja de existir
                // en el catálogo nuevo: se repone con la de arranque.
                const clase = e.target.value as ClaseMovimiento;
                setNuevo({
                  ...nuevo,
                  clase,
                  categoria: clase === "ingreso" ? "Salario" : "Mercado",
                });
              }}
            >
              <option value="gasto">Gasto</option>
              <option value="ingreso">Ingreso</option>
            </select>
          </label>

          <label className={css.campo}>
            <span className="eyebrow">Monto</span>
            <input
              ref={campoMonto}
              className="campo n"
              inputMode="decimal"
              value={nuevo.monto === 0 ? "" : String(nuevo.monto)}
              placeholder="0"
              onChange={(e) => {
                montoDeAtajo.current = false;
                setNuevo({ ...nuevo, monto: aNumero(e.target.value) });
              }}
            />
          </label>

          <label className={css.campo}>
            <span className="eyebrow">Lo pagó</span>
            <SelectorPersona
              className="campo"
              valor={nuevo.pagado_por}
              etiqueta="Quién lo pagó"
              textoComun="Sin especificar"
              onCambio={(v) => setNuevo({ ...nuevo, pagado_por: v, pagado_entre_dos: false })}
              ambos={
                nuevo.clase === "transferencia"
                  ? undefined
                  : {
                      entreDos: nuevo.pagado_entre_dos,
                      onElegir: () => setNuevo({ ...nuevo, pagado_por: null, pagado_entre_dos: true }),
                    }
              }
            />
          </label>

          <label className={`${css.campo} ${css.checkbox}`}>
            <input
              type="checkbox"
              checked={nuevo.compartido}
              onChange={(e) => setNuevo({ ...nuevo, compartido: e.target.checked })}
            />
            <span>Es del bote común</span>
          </label>

          {nuevo.clase === "gasto" && (
            <label className={`${css.campo} ${css.checkbox}`}>
              <input
                type="checkbox"
                checked={nuevo.extraordinario}
                onChange={(e) => setNuevo({ ...nuevo, extraordinario: e.target.checked })}
              />
              <span title="Compra puntual que no se repite">Es extraordinario</span>
            </label>
          )}

          <button type="submit" className="pill primaria" disabled={nuevo.monto <= 0}>
            Anotar
          </button>
        </form>

        {puedeGuardarFrecuente ? (
          <button type="button" className={css.guardarFrecuente} onClick={() => void guardarComoFrecuente()}>
            + Guardar «{nuevo.concepto.trim()}» como frecuente
          </button>
        ) : (
          frecuenteGuardado &&
          yaEsFrecuente(frecuenteGuardado, conceptos) && (
            <p className={css.frecuentesPista}>«{frecuenteGuardado}» ya está entre los frecuentes.</p>
          )
        )}

        {/* Se mira un mes y se anota en otro: el movimiento se guarda bien
            pero desaparece de la vista, y parece que no se hubiera guardado. */}
        {mesDe(nuevo.fecha) !== mes && (
          <p className={css.avisoMes}>
            Esta fecha cae en <b>{nombrePeriodo(`${mesDe(nuevo.fecha)}-01`)}</b>, pero estás viendo{" "}
            <b>{nombrePeriodo(`${mes}-01`)}</b>. El movimiento se guardará donde dice la fecha y no
            aparecerá en esta lista.
          </p>
        )}
      </section>

      <section className="panel">
        <header>
          <div>
            <h2>Presupuestado contra ejecutado</h2>
            <p className="nota">Dónde se les está yendo la mano este mes.</p>
          </div>
          <EnlaceEditar a="/presupuesto" texto="Editar el presupuesto" />
        </header>
        <ComparativaPresupuesto lineas={comparativa} />

        {extraordinarios.length > 0 && (
          <div className={css.extraordinarios}>
            <div className={css.extraCabeza}>
              <span className="eyebrow">Aparte · gastos extraordinarios</span>
              <span className={css.extraTotal}>{$(totalExtraordinario)}</span>
            </div>
            <p className={css.extraNota}>
              Compras puntuales que no se repiten. Salieron del bolsillo igual, pero no se
              comparan contra el presupuesto porque este describe lo recurrente.
            </p>
            <ul className={css.extraLista}>
              {extraordinarios.map((m) => (
                <li key={m.id}>
                  <span className={css.extraConcepto}>{m.concepto}</span>
                  <span className={css.extraCategoria}>{etiquetaCategoria(m.categoria)}</span>
                  <span className={css.extraMonto}>{$(Number(m.monto))}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <LiquidacionBote mes={mes} delMes={delMes} />

      <section className="panel">
        <header>
          <div>
            <h2>Detalle del mes</h2>
            <p className="nota">{delMes.length} movimientos registrados.</p>
          </div>
        </header>

        {delMes.length === 0 && (
          <p className="vacio">
            Sin movimientos en {nombrePeriodo(`${mes}-01`)}. Anota uno arriba o importa el
            extracto del banco.
          </p>
        )}

        {semanas.map(([clave, lista], idx) => {
          const { ingresos: entroSemana, gastos: salioSemana } = totalesPorClase(lista);
          return (
        <details
          key={clave}
          className={css.semana}
          open={abiertas[clave] ?? idx === 0}
          onToggle={(e) => {
            const abierta = e.currentTarget.open;
            setAbiertas((s) => (s[clave] === abierta ? s : { ...s, [clave]: abierta }));
          }}
        >
          <summary className={css.semanaCabeza}>
            <span className={css.semanaFlecha} aria-hidden="true">
              ▸
            </span>
            <span className={css.semanaTitulo}>
              Del {fechaCorta(clave)} al {fechaCorta(sumarDias(clave, 6))}
            </span>
            <span className={css.semanaDatos}>
              {lista.length} {lista.length === 1 ? "movimiento" : "movimientos"}
              {entroSemana > 0 && (
                <>
                  {" "}
                  · entró <b className="num">{$(entroSemana)}</b>
                </>
              )}{" "}
              · salió <b className="num">{$(salioSemana)}</b>
            </span>
          </summary>
        <div className="tablaScroll">
          <table className={`datos ${css.detalle}`}>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Concepto</th>
                <th>Categoría</th>
                <th>Lo pagó</th>
                <th className="r">Monto</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lista.map((m) => (
                <tr key={m.id} data-lado={ladoDe(m.pagado_por)} data-ingreso={m.clase === "ingreso" || undefined}>
                  <td>
                    <input
                      // La key la reinicia si la fecha cambia desde el otro
                      // teléfono; si no, se quedaría mostrando la vieja.
                      key={m.fecha}
                      type="date"
                      className={css.fechaFila}
                      aria-label={`Fecha de ${m.concepto}`}
                      title={fechaCorta(m.fecha)}
                      defaultValue={m.fecha}
                      // En el celular la fecha llega por el selector, sin
                      // salir del campo, así que se guarda al cambiar. Pero
                      // escribiendo el año, «2» ya es una fecha válida (año
                      // 0002): solo se guarda con un año completo y creíble.
                      onChange={(e) =>
                        esFechaCompleta(e.target.value) &&
                        e.target.value !== m.fecha &&
                        void editar("movimientos", m.id, { fecha: e.target.value })
                      }
                    />
                  </td>
                  <td>
                    <input
                      aria-label="Concepto"
                      defaultValue={m.concepto}
                      onBlur={(e) =>
                        e.target.value !== m.concepto &&
                        void editar("movimientos", m.id, { concepto: e.target.value })
                      }
                    />
                  </td>
                  <td>
                    {m.clase === "transferencia" ? (
                      <span className={css.entreUstedes}>Entre ustedes</span>
                    ) : m.clase === "ingreso" ? (
                      <select
                        aria-label="Fuente del ingreso"
                        value={m.categoria}
                        onChange={(e) => void editar("movimientos", m.id, { categoria: e.target.value })}
                      >
                        {CATEGORIAS_INGRESO.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <SelectorVinculo
                        etiqueta={`Categoría, cuota o aporte de ${m.concepto}`}
                        valor={valorDeVinculo(vinculoDe(m))}
                        onCambio={(v) => void revincular(m, v)}
                      />
                    )}
                  </td>
                  <td>
                    <SelectorPersona
                      valor={m.pagado_por}
                      etiqueta="Quién lo pagó"
                      textoComun="Sin especificar"
                      onCambio={(v) =>
                        void editar("movimientos", m.id, {
                          pagado_por: v,
                          ...(m.pagado_entre_dos ? { pagado_entre_dos: false } : {}),
                        })
                      }
                      ambos={
                        m.clase === "transferencia"
                          ? undefined
                          : {
                              entreDos: m.pagado_entre_dos === true,
                              onElegir: () =>
                                void editar("movimientos", m.id, { pagado_por: null, pagado_entre_dos: true }),
                            }
                      }
                    />
                  </td>
                  <td className="r">
                    {m.deuda_id || m.meta_id ? (
                      // Cambiar el monto dejaría el saldo de la deuda (o el
                      // acumulado de la meta) con el valor viejo: para
                      // corregirlo se le quita la etiqueta (todo vuelve), se
                      // corrige y se etiqueta de nuevo.
                      <span
                        className={`num ${css.montoFijo}`}
                        title="Para corregirlo, quítenle la etiqueta de cuota o aporte, corrijan el monto y vuelvan a etiquetarlo"
                      >
                        {$(Number(m.monto))}
                      </span>
                    ) : (
                      <CampoMoneda
                        valor={Number(m.monto)}
                        etiqueta="Monto"
                        onCambio={(v) => void editar("movimientos", m.id, { monto: v })}
                      />
                    )}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {m.clase === "ingreso" && corte !== null && (
                      <select
                        className={css.cuentaPara}
                        aria-label="Mes al que cuenta este ingreso"
                        title="A qué mes cuenta este ingreso"
                        value={mesContable(m, corte)}
                        data-movido={atribuidoAOtroMes(m, corte)}
                        onChange={(e) => {
                          // Si eligen lo que la regla ya decide sola, se borra
                          // la excepción; si no, queda fijada en el movimiento.
                          const auto = mesContable({ ...m, cuenta_para: null }, corte);
                          void editar("movimientos", m.id, {
                            cuenta_para: e.target.value === auto ? null : `${e.target.value}-01`,
                          });
                        }}
                      >
                        {[mesDe(m.fecha), mesSiguiente(mesDe(m.fecha))].map((op) => (
                          <option key={op} value={op}>
                            → {nombrePeriodo(`${op}-01`)}
                          </option>
                        ))}
                      </select>
                    )}
                    {m.clase === "ingreso" && corte === null && <Etiqueta lado="neutro" texto="Ingreso" />}
                    {m.clase === "transferencia" && (
                      <Etiqueta lado={ladoDe(m.pagado_por)} texto="Liquidación" />
                    )}
                    {m.compartido && <Etiqueta lado="comun" texto="Bote" />}
                    {m.extraordinario && <Etiqueta lado="neutro" texto="Extra" />}
                    {m.origen === "importado" && <Etiqueta lado={ladoDe(m.pagado_por)} texto="CSV" />}
                    <button
                      className="borrar"
                      aria-label={`Eliminar ${m.concepto}`}
                      onClick={() => void borrarMovimiento(m)}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </details>
          );
        })}
      </section>
    </>
  );
}
