import { describe, expect, it } from "vitest";
import {
  calcularFinanzas,
  esGastoCorriente,
  esGastoExtraordinario,
  esAporteAMeta,
  esGastoNoPlaneado,
  esPagoDeCuota,
  gastoMensual,
  ingresoContraPlan,
  ingresoMensual,
  poderAdquisitivo,
  totalesPorClase,
  valorFuturo,
  type EntradaCalculo,
} from "@/lib/calculos";
import { deuda, gasto, ingreso, meta, movimiento } from "@/pruebas/fabricas";

describe("mensualización", () => {
  it("un ingreso quincenal vale el doble al mes", () => {
    expect(ingresoMensual({ monto: 2_000_000, frecuencia: "quincenal" })).toBe(4_000_000);
  });

  it("un seguro semestral de 600.000 cuenta como 100.000 al mes", () => {
    expect(gastoMensual({ monto: 600_000, frecuencia: "semestral" })).toBeCloseTo(100_000);
  });

  it("acepta montos que Postgres entrega como texto (numeric)", () => {
    // supabase-js devuelve `numeric` como string; el tipo dice number.
    expect(gastoMensual({ monto: "1200000" as unknown as number, frecuencia: "anual" })).toBeCloseTo(100_000);
  });
});

/**
 * Hogar de referencia: A gana 6 M, B gana 3 M (A aporta 2/3).
 * Común: arriendo 2 M, ocio 600 mil, una deuda de 500 mil de cuota y un
 * fondo de emergencia que recibe 400 mil. Cada uno tiene un gasto propio.
 */
function hogar(sobre: Partial<EntradaCalculo> = {}): EntradaCalculo {
  return {
    idA: "a",
    idB: "b",
    reparto: "proporcional",
    ingresos: [
      ingreso({ usuario_id: "a", monto: 6_000_000 }),
      ingreso({ usuario_id: "b", monto: 3_000_000 }),
    ],
    gastos: [
      gasto({ categoria: "Vivienda", monto: 2_000_000, tipo: "fijo" }),
      gasto({ categoria: "Ocio", monto: 600_000 }),
      gasto({ usuario_id: "a", categoria: "Personal", monto: 300_000 }),
      gasto({ usuario_id: "b", categoria: "Transporte", monto: 1_200_000, frecuencia: "semestral", tipo: "fijo" }),
    ],
    deudas: [deuda({ saldo: 10_000_000, cuota: 500_000 })],
    metas: [meta({ es_emergencia: true, aporte: 400_000, acumulado: 3_600_000, objetivo: 21_600_000 })],
    ...sobre,
  };
}

describe("calcularFinanzas", () => {
  it("suma ingresos y mide la participación de cada uno", () => {
    const f = calcularFinanzas(hogar());
    expect(f.ingreso).toBe(9_000_000);
    expect(f.participacionA).toBeCloseTo(2 / 3);
    expect(f.participacionB).toBeCloseTo(1 / 3);
  });

  it("mensualiza los gastos antes de sumarlos y separa fijos de variables", () => {
    const f = calcularFinanzas(hogar());
    expect(f.gastos).toBeCloseTo(3_100_000);
    expect(f.gastosFijos).toBeCloseTo(2_200_000);
    expect(f.gastosVariables).toBeCloseTo(900_000);
    expect(f.gastoComun).toBe(2_600_000);
    expect(f.gastoA).toBe(300_000);
    expect(f.gastoB).toBeCloseTo(200_000);
  });

  it("ordena las categorías de mayor a menor y omite las vacías", () => {
    const f = calcularFinanzas(hogar());
    expect(f.porCategoria.map((c) => c.categoria)).toEqual(["Vivienda", "Ocio", "Personal", "Transporte"]);
  });

  it("calcula disponible, libre y tasa de ahorro", () => {
    const f = calcularFinanzas(hogar());
    expect(f.disponible).toBeCloseTo(5_400_000);
    expect(f.libre).toBeCloseTo(5_000_000);
    expect(f.tasaAhorro).toBeCloseTo(0.6);
  });

  it("reparte el bote común en proporción al ingreso", () => {
    const f = calcularFinanzas(hogar());
    expect(f.bote).toBe(3_500_000);
    expect(f.boteA).toBeCloseTo(3_500_000 * (2 / 3));
    expect(f.boteB).toBeCloseTo(3_500_000 / 3);
  });

  it("con reparto mitad y mitad el bote se parte igual sin importar el ingreso", () => {
    const f = calcularFinanzas(hogar({ reparto: "mitad" }));
    expect(f.boteA).toBe(1_750_000);
    expect(f.boteB).toBe(1_750_000);
  });

  it.each(["proporcional", "mitad"] as const)(
    "lo que le queda a cada uno suma exactamente lo libre del hogar (reparto %s)",
    (reparto) => {
      // Invariante: el reparto mueve plata entre los dos, nunca la crea ni la pierde.
      const f = calcularFinanzas(hogar({ reparto }));
      expect(f.quedaA + f.quedaB).toBeCloseTo(f.libre);
    },
  );

  it("mide el colchón en meses de costo de vida", () => {
    const f = calcularFinanzas(hogar());
    expect(f.costoVida).toBeCloseTo(3_600_000);
    expect(f.fondo).toBe(3_600_000);
    expect(f.fondoObjetivo).toBe(21_600_000);
    expect(f.mesesColchon).toBeCloseTo(1);
  });

  it("sin ingresos no divide por cero", () => {
    const f = calcularFinanzas(hogar({ ingresos: [] }));
    expect(f.participacionA).toBe(0.5);
    expect(f.tasaAhorro).toBe(0);
    expect(f.regla.necesidades.fraccion).toBe(0);
  });

  it("sin pareja unida, los ingresos con usuario_id ajeno no se atribuyen a B", () => {
    const f = calcularFinanzas(hogar({ idB: null }));
    expect(f.ingresoB).toBe(0);
    expect(f.participacionA).toBe(1);
  });
});

describe("regla 50/30/20", () => {
  const conGastos = (...gastos: Parameters<typeof gasto>[0][]) =>
    calcularFinanzas({
      idA: "a",
      idB: null,
      reparto: "proporcional",
      ingresos: [ingreso({ usuario_id: "a", monto: 1_000_000 })],
      gastos: gastos.map((g) => gasto(g)),
      deudas: [],
      metas: [],
    }).regla;

  it("necesidades hasta 50 % están bien", () => {
    expect(conGastos({ categoria: "Vivienda", monto: 500_000 }).necesidades.estado).toBe("ok");
  });

  it("necesidades hasta 20 % por encima del objetivo son advertencia", () => {
    expect(conGastos({ categoria: "Vivienda", monto: 550_000 }).necesidades.estado).toBe("warn");
  });

  it("necesidades más allá de eso son críticas", () => {
    expect(conGastos({ categoria: "Vivienda", monto: 650_000 }).necesidades.estado).toBe("crit");
  });

  it("los gustos son todo lo no esencial", () => {
    const r = conGastos({ categoria: "Vivienda", monto: 400_000 }, { categoria: "Ocio", monto: 250_000 });
    expect(r.gustos.valor).toBe(250_000);
    expect(r.gustos.estado).toBe("ok");
  });

  it("un ahorro entre la mitad del objetivo y el objetivo es advertencia; menos, crítico", () => {
    expect(conGastos({ categoria: "Vivienda", monto: 850_000 }).ahorro.estado).toBe("warn");
    expect(conGastos({ categoria: "Vivienda", monto: 950_000 }).ahorro.estado).toBe("crit");
  });
});

describe("clases de gasto", () => {
  const corriente = movimiento({ clase: "gasto", extraordinario: false });
  const extra = movimiento({ clase: "gasto", extraordinario: true });
  const deFijo = movimiento({ clase: "gasto", gasto_id: "g1" });
  const dePendiente = movimiento({ clase: "gasto", pendiente_id: "p1" });
  const entrada = movimiento({ clase: "ingreso" });
  const traslado = movimiento({ clase: "transferencia" });

  it("corriente y extraordinario se excluyen entre sí y solo aplican a gastos", () => {
    for (const m of [corriente, extra, deFijo, dePendiente, entrada, traslado]) {
      expect(esGastoCorriente(m) && esGastoExtraordinario(m)).toBe(false);
      if (m.clase !== "gasto") {
        expect(esGastoCorriente(m) || esGastoExtraordinario(m)).toBe(false);
      } else {
        expect(esGastoCorriente(m) || esGastoExtraordinario(m)).toBe(true);
      }
    }
  });

  it("lo planeado es corriente pero no cuenta como no planeado", () => {
    expect(esGastoCorriente(deFijo)).toBe(true);
    expect(esGastoNoPlaneado(deFijo)).toBe(false);
    expect(esGastoNoPlaneado(dePendiente)).toBe(false);
    expect(esGastoNoPlaneado(corriente)).toBe(true);
  });

  it("todo gasto no planeado es corriente", () => {
    for (const m of [corriente, extra, deFijo, dePendiente, entrada, traslado]) {
      if (esGastoNoPlaneado(m)) expect(esGastoCorriente(m)).toBe(true);
    }
  });
});

describe("totalesPorClase", () => {
  const movs = [
    movimiento({ clase: "ingreso", monto: 3_000_000 }),
    movimiento({ clase: "gasto", monto: 200_000 }),
    movimiento({ clase: "gasto", monto: 800_000, extraordinario: true }),
    movimiento({ clase: "gasto", monto: 50_000, gasto_id: "g1" }),
    movimiento({ clase: "transferencia", monto: 400_000 }),
  ];

  it("suma ingresos y gastos, y aparta los extraordinarios", () => {
    expect(totalesPorClase(movs)).toEqual({
      ingresos: 3_000_000,
      gastos: 1_050_000,
      extraordinarios: 800_000,
      cuotas: 0,
      aportes: 0,
      corrientes: 250_000,
    });
  });

  it("corrientes + extraordinarios es exactamente lo que salió", () => {
    const t = totalesPorClase(movs);
    expect(t.corrientes + t.extraordinarios).toBe(t.gastos);
  });

  it("coincide con sumar los predicados por separado", () => {
    const suma = (f: (m: (typeof movs)[number]) => boolean) =>
      movs.filter(f).reduce((s, m) => s + Number(m.monto), 0);
    const t = totalesPorClase(movs);
    expect(t.corrientes).toBe(suma(esGastoCorriente));
    expect(t.extraordinarios).toBe(suma(esGastoExtraordinario));
  });

  it("las transferencias no son ni ingreso ni gasto", () => {
    expect(totalesPorClase([movimiento({ clase: "transferencia", monto: 1 })])).toEqual({
      ingresos: 0,
      gastos: 0,
      extraordinarios: 0,
      cuotas: 0,
      aportes: 0,
      corrientes: 0,
    });
  });

  it("sin movimientos todo es cero", () => {
    expect(totalesPorClase([])).toEqual({ ingresos: 0, gastos: 0, extraordinarios: 0, cuotas: 0,
      aportes: 0, corrientes: 0 });
  });
});

describe("valorFuturo", () => {
  // Con la copia anterior del oráculo esto daba NaN (0 / 0).
  it("con tasa 0 es la suma simple de los aportes, nunca NaN", () => {
    expect(valorFuturo(200_000, 0, 10)).toBe(200_000 * 120);
    expect(Number.isFinite(valorFuturo(200_000, 0, 10))).toBe(true);
  });

  it("sin aporte o sin tiempo no hay nada", () => {
    expect(valorFuturo(0, 4, 10)).toBe(0);
    expect(valorFuturo(200_000, 4, 0)).toBe(0);
  });

  it("con tasa positiva siempre supera lo aportado", () => {
    for (const tasa of [0.5, 4, 12]) {
      expect(valorFuturo(100_000, tasa, 10)).toBeGreaterThan(100_000 * 120);
    }
  });

  it("crece con la tasa y con el tiempo", () => {
    expect(valorFuturo(100_000, 6, 10)).toBeGreaterThan(valorFuturo(100_000, 4, 10));
    expect(valorFuturo(100_000, 4, 20)).toBeGreaterThan(valorFuturo(100_000, 4, 10));
  });

  // La lección del oráculo: los segundos diez años producen más que los primeros.
  it("el interés compuesto hace que los segundos diez años rindan más que los primeros", () => {
    const diez = valorFuturo(200_000, 4, 10);
    const veinte = valorFuturo(200_000, 4, 20);
    expect(veinte - diez).toBeGreaterThan(diez);
  });

  it("es proporcional al aporte", () => {
    expect(valorFuturo(300_000, 4, 10)).toBeCloseTo(3 * valorFuturo(100_000, 4, 10), 6);
  });
});

describe("poderAdquisitivo", () => {
  it("sin inflación o sin tiempo no pierde nada", () => {
    expect(poderAdquisitivo(1_000_000, 0, 5)).toBe(1_000_000);
    expect(poderAdquisitivo(1_000_000, 5, 0)).toBe(1_000_000);
  });

  it("con inflación compra menos, y menos cuanto más tiempo pasa", () => {
    const cinco = poderAdquisitivo(1_000_000, 5, 5);
    expect(cinco).toBeLessThan(1_000_000);
    expect(poderAdquisitivo(1_000_000, 5, 10)).toBeLessThan(cinco);
  });

  it("es la inversa de crecer a la tasa de inflación", () => {
    expect(poderAdquisitivo(1_000_000 * Math.pow(1.05, 5), 5, 5)).toBeCloseTo(1_000_000, 6);
  });
});

describe("cuota descontada por nómina", () => {
  const conNomina = hogar({
    deudas: [
      deuda({ id: "d1", usuario_id: null, cuota: 500_000, saldo: 5_000_000 }),
      deuda({ id: "d2", usuario_id: "a", cuota: 733_000, saldo: 18_000_000, descuento_nomina: true }),
    ],
  });
  const f = calcularFinanzas(conNomina);

  it("no entra en las cuotas que salen de la cuenta", () => {
    expect(f.cuotas).toBe(500_000);
    expect(f.cuotaA).toBe(0);
    expect(f.cuotasNomina).toBe(733_000);
  });

  it("lo libre queda igual que si la deuda no existiera, porque el salario ya llega neto", () => {
    const sinLaDeuda = calcularFinanzas(
      hogar({ deudas: [deuda({ id: "d1", usuario_id: null, cuota: 500_000, saldo: 5_000_000 })] }),
    );
    expect(f.libre).toBe(sinLaDeuda.libre);
    expect(f.disponible).toBe(sinLaDeuda.disponible);
  });

  it("el colchón sí la cubre: si el ingreso se corta, la cuota vuelve al bolsillo", () => {
    expect(f.costoVida).toBe(f.gastos + 500_000 + 733_000);
  });

  it("la deuda sigue completa donde se mide la deuda en sí", () => {
    expect(f.deudaTotal).toBe(23_000_000);
  });
});

describe("cuotas pagadas (movimientos con deuda_id)", () => {
  const cuota = movimiento({ clase: "gasto", monto: 300_000, deuda_id: "nu" });
  const mercado = movimiento({ clase: "gasto", monto: 180_000 });
  const extra = movimiento({ clase: "gasto", monto: 500_000, extraordinario: true });
  const salario = movimiento({ clase: "ingreso", monto: 2_000_000 });

  it("una cuota sale de la cuenta pero no es gasto corriente ni hormiga", () => {
    expect(esPagoDeCuota(cuota)).toBe(true);
    expect(esGastoCorriente(cuota)).toBe(false);
    expect(esGastoNoPlaneado(cuota)).toBe(false);
    expect(esPagoDeCuota(mercado)).toBe(false);
  });

  it("los gastos del mes siempre suman corrientes + extraordinarios + cuotas", () => {
    const t = totalesPorClase([cuota, mercado, extra, salario]);
    expect(t.gastos).toBe(980_000);
    expect(t.cuotas).toBe(300_000);
    expect(t.corrientes + t.extraordinarios + t.cuotas).toBe(t.gastos);
    expect(t.corrientes).toBe(180_000);
  });
});

describe("aportes a metas (movimientos con meta_id)", () => {
  const aporte = movimiento({ clase: "gasto", monto: 300_000, meta_id: "colchon" });
  const cuota = movimiento({ clase: "gasto", monto: 200_000, deuda_id: "nu" });
  const mercado = movimiento({ clase: "gasto", monto: 180_000 });
  const extra = movimiento({ clase: "gasto", monto: 90_000, extraordinario: true });

  it("un aporte sale de la cuenta pero es ahorro: ni gasto corriente, ni extraordinario, ni hormiga", () => {
    expect(esAporteAMeta(aporte)).toBe(true);
    expect(esGastoCorriente(aporte)).toBe(false);
    expect(esGastoExtraordinario({ ...aporte, extraordinario: true })).toBe(false);
    expect(esGastoNoPlaneado(aporte)).toBe(false);
    expect(esAporteAMeta(cuota)).toBe(false);
  });

  it("lo que salió siempre suma corrientes + extraordinarios + cuotas + aportes", () => {
    const t = totalesPorClase([aporte, cuota, mercado, extra]);
    expect(t.aportes).toBe(300_000);
    expect(t.cuotas).toBe(200_000);
    expect(t.corrientes + t.extraordinarios + t.cuotas + t.aportes).toBe(t.gastos);
    expect(t.corrientes).toBe(180_000);
  });
});

describe("ingresoContraPlan", () => {
  it("la diferencia es lo real menos lo presupuestado", () => {
    const r = ingresoContraPlan(5_769_631, 5_800_000, "2026-11", "2026-12-01");
    expect(r.diferencia).toBe(5_769_631 - 5_800_000);
    expect(r.enCurso).toBe(false);
  });

  it("el mes actual y los futuros están en curso: lo que falta puede llegar", () => {
    expect(ingresoContraPlan(0, 1, "2026-12", "2026-12-01").enCurso).toBe(true);
    expect(ingresoContraPlan(0, 1, "2027-01", "2026-12-01").enCurso).toBe(true);
  });
});
