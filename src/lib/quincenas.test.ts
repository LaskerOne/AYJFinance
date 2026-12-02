import { describe, expect, it } from "vitest";
import { planQuincenas, type EntradaQuincenas } from "@/lib/quincenas";
import { deuda, gasto, movimiento } from "@/pruebas/fabricas";

function entrada(sobre: Partial<EntradaQuincenas> = {}): EntradaQuincenas {
  return {
    gastos: [],
    deudas: [],
    movimientos: [],
    pendientes: [],
    ingresoPresupuesto: 5_000_000,
    corte: 30,
    periodo: "2026-12",
    hoy: "2026-12-01",
    ...sobre,
  };
}

describe("planQuincenas", () => {
  it("reparte por día de pago: día 8 a la primera, día 20 a la segunda, sin día a la primera", () => {
    const [q1, q2] = planQuincenas(
      entrada({
        gastos: [
          gasto({ id: "g1", concepto: "Arriendo", monto: 450_000, tipo: "fijo", dia_pago: 8 }),
          gasto({ id: "g2", concepto: "Curso", monto: 100_000, tipo: "fijo", dia_pago: 20 }),
          gasto({ id: "g3", concepto: "Internet", monto: 200_000, tipo: "fijo" }),
        ],
      }),
    );
    expect(q1.pagos.map((p) => p.nombre)).toEqual(["Internet", "Arriendo"]);
    expect(q2.pagos.map((p) => p.nombre)).toEqual(["Curso"]);
  });

  it("cada pago sabe de qué fila nace, para pintarla completa en la pantalla", () => {
    const [q1] = planQuincenas(
      entrada({
        gastos: [gasto({ id: "g1", concepto: "Arriendo", monto: 450_000, tipo: "fijo", dia_pago: 8 })],
        deudas: [deuda({ id: "d1", nombre: "Nu", saldo: 1_000_000, cuota: 300_000, dia_pago: 4 })],
      }),
    );
    expect(q1.pagos.map((p) => p.origen)).toEqual([
      { tipo: "deuda", id: "d1" },
      { tipo: "fijo", id: "g1" },
    ]);
  });

  it("la cuota por nómina no es un pago de la quincena", () => {
    const [q1, q2] = planQuincenas(
      entrada({
        deudas: [
          deuda({ id: "d1", nombre: "Libranza", saldo: 18_000_000, cuota: 733_000, dia_pago: 8, descuento_nomina: true }),
        ],
      }),
    );
    expect([...q1.pagos, ...q2.pagos]).toHaveLength(0);
  });

  it("lo libre es el ingreso menos los pagos y el día a día prorrateado", () => {
    const [q1] = planQuincenas(
      entrada({
        gastos: [
          gasto({ id: "g1", concepto: "Arriendo", monto: 450_000, tipo: "fijo", dia_pago: 8 }),
          gasto({ id: "g2", concepto: "Mercado", monto: 620_000, tipo: "variable" }),
        ],
        movimientos: [
          movimiento({ clase: "ingreso", fecha: "2026-11-30", monto: 2_000_000, cuenta_para: "2026-12-01" }),
        ],
      }),
    );
    expect(q1.ingreso).toBe(2_000_000);
    expect(q1.libre).toBe(2_000_000 - 450_000 - 620_000 * (14 / 31));
  });
});

describe("planQuincenas con cuotas registradas", () => {
  it("la cuota registrada en el mes sale con ✓ (registrado)", () => {
    const [q1] = planQuincenas(
      entrada({
        deudas: [deuda({ id: "nu", nombre: "Nu", saldo: 1_000_000, cuota: 300_000, dia_pago: 4 })],
        movimientos: [movimiento({ fecha: "2026-12-04", deuda_id: "nu", monto: 300_000 })],
      }),
    );
    expect(q1.pagos[0].registrado).toBe(true);
  });
});
