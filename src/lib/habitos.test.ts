import { describe, expect, it } from "vitest";
import { pagosQueSeRepiten } from "@/lib/habitos";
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
