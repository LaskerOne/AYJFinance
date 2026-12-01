import { describe, expect, it } from "vitest";
import { ingresoDeOtroMes, mesContable } from "@/lib/contable";
import { movimiento } from "@/pruebas/fabricas";

const ingreso = (fecha: string, monto: number, cuenta_para: string | null = null) =>
  movimiento({ clase: "ingreso", fecha, monto, cuenta_para });

describe("mesContable", () => {
  it("con corte 30, el salario del 31 de octubre cuenta para noviembre", () => {
    expect(mesContable(ingreso("2026-10-31", 1), 30)).toBe("2026-11");
  });

  it("con corte 30, el del 29 se queda en su mes y el del 30 pasa al siguiente", () => {
    expect(mesContable(ingreso("2026-11-29", 1), 30)).toBe("2026-11");
    expect(mesContable(ingreso("2026-11-30", 1), 30)).toBe("2026-12");
  });

  it("en febrero el corte cae el último día del mes", () => {
    expect(mesContable(ingreso("2027-02-28", 1), 30)).toBe("2027-03");
  });

  it("los gastos nunca se mueven de mes", () => {
    expect(mesContable(movimiento({ clase: "gasto", fecha: "2026-11-30" }), 30)).toBe("2026-11");
  });

  it("la excepción manual manda sobre la regla", () => {
    expect(mesContable(ingreso("2026-11-30", 1, "2026-11-01"), 30)).toBe("2026-11");
  });
});

describe("ingresoDeOtroMes", () => {
  it("suma solo los ingresos que el corte trajo de otro mes", () => {
    const novContable = [
      ingreso("2026-10-31", 2_559_844),
      ingreso("2026-10-31", 754_000),
      ingreso("2026-11-15", 2_358_344),
      movimiento({ clase: "gasto", fecha: "2026-11-08", monto: 450_000 }),
    ];
    expect(ingresoDeOtroMes(novContable, 30)).toBe(3_313_844);
  });

  it("sin corte no hay nada traído de otro mes", () => {
    expect(ingresoDeOtroMes([ingreso("2026-11-30", 100)], null)).toBe(0);
  });
});
