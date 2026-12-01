import { describe, expect, it } from "vitest";
import { capitalInvertible, libertadFinanciera, resumenPatrimonio } from "@/lib/patrimonio";
import { activo, deuda } from "@/pruebas/fabricas";

describe("capitalInvertible", () => {
  it("suma valor y aporte de lo líquido, invertido y de retiro, y deja fuera los bienes", () => {
    const r = capitalInvertible([
      activo({ tipo: "ahorro", valor: 1_000_000, aporte_mensual: 100_000 }),
      activo({ tipo: "cdt", valor: 5_000_000, aporte_mensual: 0 }),
      activo({ tipo: "cesantias", valor: 3_000_000, aporte_mensual: 50_000 }),
      // Una casa no se vende de a poco para vivir de ella.
      activo({ tipo: "inmueble", valor: 300_000_000, aporte_mensual: 1_000_000 }),
    ]);
    expect(r).toEqual({ valor: 9_000_000, aporteMensual: 150_000 });
  });

  it("es exactamente el total de activos menos los bienes", () => {
    const activos = [
      activo({ tipo: "ahorro", valor: 1_000_000 }),
      activo({ tipo: "acciones", valor: 4_000_000 }),
      activo({ tipo: "inmueble", valor: 200_000_000 }),
    ];
    const resumen = resumenPatrimonio(activos, []);
    expect(capitalInvertible(activos).valor).toBe(resumen.activos - resumen.porGrupo.bienes);
  });

  it("sin activos es cero", () => {
    expect(capitalInvertible([])).toEqual({ valor: 0, aporteMensual: 0 });
  });
});

describe("resumenPatrimonio", () => {
  it("el neto es activos menos deudas, y los grupos suman el total de activos", () => {
    const r = resumenPatrimonio(
      [activo({ tipo: "ahorro", valor: 2_000_000 }), activo({ tipo: "cdt", valor: 3_000_000 })],
      [deuda({ saldo: 1_500_000 })],
    );
    expect(r.neto).toBe(r.activos - r.deudas);
    expect(Object.values(r.porGrupo).reduce((s, v) => s + v, 0)).toBe(r.activos);
    expect(r).toMatchObject({ activos: 5_000_000, deudas: 1_500_000, neto: 3_500_000 });
  });

  it("un saldo negativo de deuda no infla el patrimonio", () => {
    expect(resumenPatrimonio([], [deuda({ saldo: -100 })]).deudas).toBe(0);
  });
});

describe("libertadFinanciera", () => {
  it("con la regla del 4 % el objetivo es 25 veces el gasto anual", () => {
    expect(libertadFinanciera(4_000_000, 4, 0, 0, 4).objetivo).toBe(4_000_000 * 12 * 25);
  });

  it("si ya tienen el capital, faltan cero meses", () => {
    expect(libertadFinanciera(1_000_000, 4, 300_000_000, 0, 4).meses).toBe(0);
  });

  it("ahorrar más nunca hace tardar más", () => {
    const poco = libertadFinanciera(3_000_000, 4, 10_000_000, 1_000_000, 4).meses;
    const mucho = libertadFinanciera(3_000_000, 4, 10_000_000, 2_000_000, 4).meses;
    expect(mucho).toBeLessThanOrEqual(poco);
  });

  it("sin ahorro ni rendimiento nunca se llega", () => {
    expect(libertadFinanciera(3_000_000, 4, 10_000_000, 0, 0).meses).toBe(Infinity);
  });
});
