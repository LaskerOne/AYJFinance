import { describe, expect, it } from "vitest";
import { pagosQueSeRepiten, proyectarAlCierre } from "@/lib/habitos";
import { movimiento } from "@/pruebas/fabricas";

const pago = (concepto: string, fecha: string, monto: number) =>
  movimiento({ id: `${concepto}-${fecha}`, concepto, fecha, monto });

describe("pagosQueSeRepiten", () => {
  const plan = [
    pago("Plan celular", "2026-09-05", 50_000),
    pago("Plan celular", "2026-10-05", 50_000),
    pago("Plan celular", "2026-11-05", 50_000),
  ];

  it("detecta el mismo concepto en dos o más meses por montos parecidos", () => {
    const r = pagosQueSeRepiten(plan);
    expect(r).toHaveLength(1);
    expect(r[0].mensual).toBe(50_000);
    expect(r[0].ultimoMes).toBe("2026-11");
  });

  it("con el mes actual, un plan que lleva más de dos meses sin cobrarse sale de la lista", () => {
    expect(pagosQueSeRepiten(plan, "2026-12")).toHaveLength(1);
    expect(pagosQueSeRepiten(plan, "2027-01")).toHaveLength(1);
    expect(pagosQueSeRepiten(plan, "2027-02")).toHaveLength(0);
  });

  it("sin mes actual mira todo el histórico, que es lo que usa el clasificador", () => {
    expect(pagosQueSeRepiten(plan, undefined)).toHaveLength(1);
  });

  it("montos muy distintos no son una cuota: es una compra que se repitió de casualidad", () => {
    const r = pagosQueSeRepiten([
      pago("Mercado", "2026-10-02", 80_000),
      pago("Mercado", "2026-11-02", 300_000),
    ]);
    expect(r).toHaveLength(0);
  });
});

describe("proyectarAlCierre", () => {
  it("un mes que ya terminó es su total tal cual", () => {
    expect(proyectarAlCierre(300_000, "2026-10", "2026-11-15")).toBe(300_000);
  });

  it("el mes en curso se proyecta por los días que lleva", () => {
    // 150.000 en 15 días de noviembre (30 días) llega a 300.000 al cierre.
    expect(proyectarAlCierre(150_000, "2026-11", "2026-11-15")).toBe(300_000);
    // Febrero de 2028 tiene 29 días.
    expect(proyectarAlCierre(100_000, "2028-02", "2028-02-10")).toBeCloseTo(290_000, 6);
  });

  it("el último día del mes, lo proyectado es lo que lleva", () => {
    expect(proyectarAlCierre(420_000, "2026-11", "2026-11-30")).toBe(420_000);
  });

  it("en el mes en curso nunca proyecta menos de lo que ya se gastó", () => {
    for (const dia of ["01", "07", "15", "29", "31"]) {
      expect(proyectarAlCierre(50_000, "2026-12", "2026-12-" + dia)).toBeGreaterThanOrEqual(50_000);
    }
  });
});
