import { describe, expect, it } from "vitest";
import { gastoMensual } from "@/lib/calculos";
import { aportesDelMes, cuotasDelMes, fijosDelMes } from "@/lib/fijos";
import type { GastoPresupuesto, Movimiento } from "@/models/dominio";
import { deuda, gasto, meta, movimiento } from "@/pruebas/fabricas";

const HOY = "2026-09-20";
const PERIODO = "2026-09";

/** Un gasto fijo; cada prueba declara solo lo que le importa. */
const fijo = (p: Partial<GastoPresupuesto> = {}) => gasto({ tipo: "fijo", monto: 100_000, ...p });

describe("fijosDelMes: qué entra a la lista", () => {
  it("solo los gastos fijos con monto: los variables y los de monto cero no entran", () => {
    const r = fijosDelMes(
      [
        fijo({ id: "a" }),
        gasto({ id: "v", tipo: "variable", monto: 50_000 }),
        fijo({ id: "cero", monto: 0 }),
      ],
      [],
      PERIODO,
      HOY,
    );
    expect(r.fijos.map((f) => f.gasto.id)).toEqual(["a"]);
    expect(r.sinMes).toBe(0);
  });

  it("sin gastos ni movimientos devuelve todo vacío", () => {
    expect(fijosDelMes([], [], PERIODO, HOY)).toEqual({ fijos: [], sinMes: 0 });
  });

  it("un periódico entra solo en su mes de pago y en los del ciclo", () => {
    const anual = fijo({ id: "anual", frecuencia: "anual", mes_pago: 9, monto: 1_200_000 });
    const trimestral = fijo({ id: "tri", frecuencia: "trimestral", mes_pago: 2, monto: 90_000 });
    const mesesDe = (id: string) =>
      Array.from({ length: 12 }, (_, i) => i + 1).filter((m) =>
        fijosDelMes([anual, trimestral], [], `2026-${String(m).padStart(2, "0")}`, HOY).fijos.some((f) => f.gasto.id === id),
      );
    expect(mesesDe("anual")).toEqual([9]);
    // Trimestral con mes de pago 2: febrero, mayo, agosto y noviembre.
    expect(mesesDe("tri")).toEqual([2, 5, 8, 11]);
  });

  it("un periódico sin mes de pago no entra y se cuenta aparte", () => {
    const r = fijosDelMes(
      [fijo({ id: "a", frecuencia: "anual" }), fijo({ id: "b", frecuencia: "bimestral", mes_pago: null }), fijo({ id: "m" })],
      [],
      PERIODO,
      HOY,
    );
    expect(r.fijos.map((f) => f.gasto.id)).toEqual(["m"]);
    expect(r.sinMes).toBe(2);
  });

  it("los fijos mensuales aparecen en todos los meses del año", () => {
    for (let m = 1; m <= 12; m++) {
      const periodo = `2026-${String(m).padStart(2, "0")}`;
      expect(fijosDelMes([fijo()], [], periodo, HOY).fijos).toHaveLength(1);
    }
  });
});

describe("fijosDelMes: el monto", () => {
  it("un periódico con mes de pago cobra el ciclo entero ese mes", () => {
    const [f] = fijosDelMes([fijo({ frecuencia: "anual", mes_pago: 9, monto: 1_200_000 })], [], PERIODO, HOY).fijos;
    expect(f.monto).toBe(1_200_000);
  });

  it("un mensual cobra su monto y un quincenal el equivalente mensual", () => {
    const r = fijosDelMes(
      [fijo({ id: "m", monto: 300_000 }), fijo({ id: "q", frecuencia: "quincenal", monto: 150_000 })],
      [],
      PERIODO,
      HOY,
    );
    const por = Object.fromEntries(r.fijos.map((f) => [f.gasto.id, f.monto]));
    expect(por.m).toBe(300_000);
    expect(por.q).toBe(300_000);
  });

  it("invariante: lo no puntual coincide con gastoMensual del presupuesto", () => {
    const gastos = [fijo({ id: "a", monto: 123_456 }), fijo({ id: "b", frecuencia: "quincenal", monto: 77_000 })];
    for (const f of fijosDelMes(gastos, [], PERIODO, HOY).fijos) {
      expect(f.monto).toBe(gastoMensual(f.gasto));
    }
  });

  it("acepta montos que llegan como texto numérico", () => {
    const g = fijo({ monto: "250000" as unknown as number });
    const [f] = fijosDelMes([g], [], PERIODO, HOY).fijos;
    expect(f.monto).toBe(250_000);
  });
});

describe("fijosDelMes: la fecha propuesta", () => {
  it("usa el día de pago del gasto", () => {
    expect(fijosDelMes([fijo({ dia_pago: 5 })], [], PERIODO, HOY).fijos[0].fecha).toBe("2026-09-05");
  });

  it("un día 31 cae en el último día de meses cortos y de febrero", () => {
    const g = fijo({ dia_pago: 31 });
    expect(fijosDelMes([g], [], "2026-02", HOY).fijos[0].fecha).toBe("2026-02-28");
    // 2028 es bisiesto.
    expect(fijosDelMes([g], [], "2028-02", HOY).fijos[0].fecha).toBe("2028-02-29");
    expect(fijosDelMes([g], [], "2026-04", HOY).fijos[0].fecha).toBe("2026-04-30");
    expect(fijosDelMes([g], [], "2026-12", HOY).fijos[0].fecha).toBe("2026-12-31");
  });

  it("sin día de pago: en el mes en curso, el día de hoy; en otro mes, el día 1", () => {
    const g = fijo();
    expect(fijosDelMes([g], [], "2026-09", "2026-09-20").fijos[0].fecha).toBe("2026-09-20");
    expect(fijosDelMes([g], [], "2026-10", "2026-09-20").fijos[0].fecha).toBe("2026-10-01");
    expect(fijosDelMes([g], [], "2026-08", "2026-09-20").fijos[0].fecha).toBe("2026-08-01");
  });

  it("invariante: la fecha siempre pertenece al período pedido y es válida", () => {
    for (const periodo of ["2026-01", "2026-02", "2026-06", "2028-02", "2026-12"]) {
      for (const dia of [null, 1, 15, 28, 29, 30, 31]) {
        const [f] = fijosDelMes([fijo({ dia_pago: dia })], [], periodo, "2026-01-31").fijos;
        expect(f.fecha.startsWith(`${periodo}-`)).toBe(true);
        const d = new Date(`${f.fecha}T00:00:00Z`);
        expect(Number.isNaN(d.getTime())).toBe(false);
        expect(d.toISOString().startsWith(f.fecha)).toBe(true);
      }
    }
  });
});

describe("fijosDelMes: movimientos registrados y parecidos", () => {
  const g = fijo({ id: "luz", categoria: "Servicios", concepto: "Energía (EPM)", monto: 180_000, dia_pago: 10 });

  it("un movimiento vinculado por gasto_id en ese mes lo da por registrado", () => {
    const m = movimiento({ id: "m1", gasto_id: "luz", fecha: "2026-09-11" });
    const [f] = fijosDelMes([g], [m], PERIODO, HOY).fijos;
    expect(f.registrado).toBe(m);
    expect(f.parecido).toBeNull();
  });

  it("el mismo vínculo de otro mes no cuenta como registrado", () => {
    const m = movimiento({ id: "m1", gasto_id: "luz", fecha: "2026-08-11" });
    const [f] = fijosDelMes([g], [m], PERIODO, HOY).fijos;
    expect(f.registrado).toBeNull();
    expect(f.parecido).toBeNull();
  });

  it("detecta un movimiento a mano por concepto parecido, ignorando tildes y signos", () => {
    const m = movimiento({ id: "m1", categoria: "Servicios", concepto: "energia epm sep" });
    expect(fijosDelMes([g], [m], PERIODO, HOY).fijos[0].parecido).toBe(m);
  });

  it("detecta un movimiento a mano por monto, con tolerancia de 1 %", () => {
    const cerca = movimiento({ id: "c", categoria: "Servicios", concepto: "Recibo", monto: 181_800 });
    const lejos = movimiento({ id: "l", categoria: "Servicios", concepto: "Recibo", monto: 181_801 });
    expect(fijosDelMes([g], [cerca], PERIODO, HOY).fijos[0].parecido).toBe(cerca);
    expect(fijosDelMes([g], [lejos], PERIODO, HOY).fijos[0].parecido).toBeNull();
  });

  it("no se parece si la categoría es distinta, si es un ingreso o si es de otro mes", () => {
    const base = { concepto: "Energía EPM", monto: 180_000 };
    const otraCategoria = movimiento({ id: "1", categoria: "Mercado", ...base });
    const ingreso = movimiento({ id: "2", categoria: "Servicios", clase: "ingreso", ...base });
    const otroMes = movimiento({ id: "3", categoria: "Servicios", fecha: "2026-08-10", ...base });
    expect(fijosDelMes([g], [otraCategoria, ingreso, otroMes], PERIODO, HOY).fijos[0].parecido).toBeNull();
  });

  it("conceptos de menos de 3 letras no sirven para comparar", () => {
    const corto = fijo({ id: "c", categoria: "Servicios", concepto: "TV", monto: 0.5 });
    const m = movimiento({ categoria: "Servicios", concepto: "TV", monto: 999_999 });
    expect(fijosDelMes([corto], [m], PERIODO, HOY).fijos[0].parecido).toBeNull();
  });

  it("un movimiento ya vinculado a otro gasto nunca es «parecido»", () => {
    const m = movimiento({ id: "m", gasto_id: "otro", categoria: "Servicios", concepto: "Energía EPM" });
    expect(fijosDelMes([g], [m], PERIODO, HOY).fijos[0].parecido).toBeNull();
  });

  it("invariante: un movimiento a mano se sugiere para un solo fijo", () => {
    const a = fijo({ id: "a", categoria: "Servicios", concepto: "Agua", monto: 100_000, orden: 1 });
    const b = fijo({ id: "b", categoria: "Servicios", concepto: "Gas", monto: 100_000, orden: 2 });
    const m = movimiento({ id: "m", categoria: "Servicios", concepto: "Pago", monto: 100_000 });
    const r = fijosDelMes([a, b], [m], PERIODO, HOY).fijos;
    const usos = r.filter((f) => f.parecido?.id === "m");
    expect(usos).toHaveLength(1);
    expect(usos[0].gasto.id).toBe("a");
  });

  it("invariante: un fijo registrado nunca trae un «parecido»", () => {
    const movs: Movimiento[] = [
      movimiento({ id: "v", gasto_id: "luz" }),
      movimiento({ id: "p", categoria: "Servicios", concepto: "Energía EPM", monto: 180_000 }),
    ];
    for (const f of fijosDelMes([g], movs, PERIODO, HOY).fijos) {
      if (f.registrado) expect(f.parecido).toBeNull();
    }
  });
});

describe("fijosDelMes: orden y pureza", () => {
  it("ordena por fecha, con los ya registrados al final", () => {
    const gastos = [
      fijo({ id: "tarde", dia_pago: 25, orden: 0 }),
      fijo({ id: "temprano", dia_pago: 3, orden: 1 }),
      fijo({ id: "hecho", dia_pago: 1, orden: 2 }),
    ];
    const movs = [movimiento({ id: "m", gasto_id: "hecho" })];
    const r = fijosDelMes(gastos, movs, PERIODO, HOY);
    expect(r.fijos.map((f) => f.gasto.id)).toEqual(["temprano", "tarde", "hecho"]);
  });

  it("a igual fecha, desempata por el orden del presupuesto", () => {
    const gastos = [fijo({ id: "b", dia_pago: 5, orden: 2 }), fijo({ id: "a", dia_pago: 5, orden: 1 })];
    expect(fijosDelMes(gastos, [], PERIODO, HOY).fijos.map((f) => f.gasto.id)).toEqual(["a", "b"]);
  });

  it("no muta las listas recibidas", () => {
    const gastos = [fijo({ id: "z", dia_pago: 20 }), fijo({ id: "y", dia_pago: 2 })];
    const movs = [movimiento({ id: "m1" })];
    const copiaG = JSON.parse(JSON.stringify(gastos));
    const copiaM = JSON.parse(JSON.stringify(movs));
    fijosDelMes(gastos, movs, PERIODO, HOY);
    expect(gastos).toEqual(copiaG);
    expect(movs).toEqual(copiaM);
  });

  it("es determinista: mismos datos, mismo resultado", () => {
    const gastos = [fijo({ id: "a", dia_pago: 4 }), fijo({ id: "b", frecuencia: "anual", mes_pago: 9, monto: 12_000 })];
    expect(fijosDelMes(gastos, [], PERIODO, HOY)).toEqual(fijosDelMes(gastos, [], PERIODO, HOY));
  });
});

describe("cuotasDelMes", () => {
  const deudas = [
    deuda({ id: "nu", nombre: "Nu", saldo: 1_500_000, cuota: 300_000, dia_pago: 4, seguro_mensual: 5_000 }),
    deuda({ id: "lib", nombre: "Libranza", saldo: 18_000_000, cuota: 733_000, dia_pago: 8, descuento_nomina: true }),
    deuda({ id: "vieja", nombre: "Saldada", saldo: 0, cuota: 100_000 }),
    deuda({ id: "sin", nombre: "Sin cuota", saldo: 500_000, cuota: 0 }),
  ];

  it("propone las cuotas que salen de la cuenta, con seguro y manejo, en su día de pago", () => {
    const c = cuotasDelMes(deudas, [], PERIODO, HOY);
    expect(c.map((x) => x.deuda.id)).toEqual(["nu"]);
    expect(c[0].monto).toBe(305_000);
    expect(c[0].fecha).toBe("2026-09-04");
  });

  it("marca como registrada la que tiene un movimiento atado a su deuda en el mes", () => {
    const pago = movimiento({ id: "p", fecha: "2026-09-04", deuda_id: "nu", monto: 305_000 });
    const otroMes = movimiento({ id: "q", fecha: "2026-08-04", deuda_id: "nu", monto: 305_000 });
    expect(cuotasDelMes(deudas, [otroMes], PERIODO, HOY)[0].registrado).toBeNull();
    expect(cuotasDelMes(deudas, [pago], PERIODO, HOY)[0].registrado?.id).toBe("p");
  });

  it("una deuda saldada con su última cuota registrada este mes sigue a la vista", () => {
    const ultima = movimiento({ id: "u", fecha: "2026-09-10", deuda_id: "vieja", monto: 100_000 });
    expect(cuotasDelMes(deudas, [ultima], PERIODO, HOY).map((x) => x.deuda.id)).toContain("vieja");
  });
});

describe("cuotasDelMes: la cuota que ya anotaron a mano", () => {
  const nu = deuda({ id: "nu", nombre: "Tarjeta Nu", saldo: 1_500_000, cuota: 300_000, dia_pago: 4 });

  it("reconoce un gasto con el nombre de la deuda o el mismo monto, sin vínculo", () => {
    const porNombre = movimiento({ id: "a", fecha: "2026-09-05", concepto: "Pago tarjeta nu", monto: 280_000 });
    const porMonto = movimiento({ id: "b", fecha: "2026-09-05", concepto: "Pago", monto: 300_000 });
    expect(cuotasDelMes([nu], [porNombre], PERIODO, HOY)[0].parecido?.id).toBe("a");
    expect(cuotasDelMes([nu], [porMonto], PERIODO, HOY)[0].parecido?.id).toBe("b");
  });

  it("no propone lo que ya es de un fijo, de otra deuda o de otro mes", () => {
    const deFijo = movimiento({ id: "c", fecha: "2026-09-05", monto: 300_000, gasto_id: "g1" });
    const otroMes = movimiento({ id: "d", fecha: "2026-08-05", monto: 300_000 });
    expect(cuotasDelMes([nu], [deFijo, otroMes], PERIODO, HOY)[0].parecido).toBeNull();
  });
});

describe("aportesDelMes", () => {
  const metas = [
    meta({ id: "col", nombre: "Colchón", objetivo: 6_000_000, acumulado: 1_000_000, aporte: 300_000, orden: 0 }),
    meta({ id: "viaje", nombre: "Viaje", objetivo: 2_000_000, acumulado: 1_900_000, aporte: 300_000, orden: 1 }),
    meta({ id: "lista", nombre: "Moto", objetivo: 1_000_000, acumulado: 1_000_000, aporte: 200_000, orden: 2 }),
    meta({ id: "sin", nombre: "Sin aporte", objetivo: 1_000_000, aporte: 0, orden: 3 }),
  ];

  it("propone el aporte de cada meta, sin pasarse de lo que le falta", () => {
    const a = aportesDelMes(metas, [], PERIODO, HOY);
    expect(a.map((x) => [x.meta.id, x.monto])).toEqual([
      ["col", 300_000],
      ["viaje", 100_000],
    ]);
    expect(a[0].fecha).toBe(HOY);
  });

  it("marca el registrado del mes y reconoce el que anotaron a mano", () => {
    const hecho = movimiento({ id: "h", fecha: "2026-09-02", meta_id: "col", monto: 300_000 });
    const aMano = movimiento({ id: "m", fecha: "2026-09-03", concepto: "Paso al viaje", monto: 50_000 });
    const a = aportesDelMes(metas, [hecho, aMano], PERIODO, HOY);
    expect(a.find((x) => x.meta.id === "col")?.registrado?.id).toBe("h");
    expect(a.find((x) => x.meta.id === "viaje")?.parecido?.id).toBe("m");
  });

  it("una meta cumplida con su último aporte registrado este mes sigue a la vista", () => {
    const ultimo = movimiento({ id: "u", fecha: "2026-09-02", meta_id: "lista", monto: 200_000 });
    expect(aportesDelMes(metas, [ultimo], PERIODO, HOY).map((x) => x.meta.id)).toContain("lista");
  });

  it("una cuota ya atada a su deuda no se confunde con un aporte", () => {
    const cuota = movimiento({ id: "c", fecha: "2026-09-02", deuda_id: "nu", monto: 300_000 });
    expect(aportesDelMes(metas, [cuota], PERIODO, HOY)[0].parecido).toBeNull();
  });
});
