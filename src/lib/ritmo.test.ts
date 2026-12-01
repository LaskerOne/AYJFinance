import { describe, expect, it } from "vitest";
import { ideal, ritmoDelMes } from "@/lib/ritmo";
import { movimiento } from "@/pruebas/fabricas";

const gasto = (fecha: string, monto: number, extra = {}) =>
  movimiento({ clase: "gasto", fecha, monto, ...extra });

describe("ritmoDelMes", () => {
  const movs = [
    gasto("2026-12-01", 100_000),
    gasto("2026-12-01", 50_000),
    gasto("2026-12-03", 30_000),
    gasto("2026-12-04", 999_000, { extraordinario: true }),
    movimiento({ clase: "ingreso", fecha: "2026-12-02", monto: 5_000_000 }),
    gasto("2026-11-30", 70_000),
  ];

  it("el acumulado llega hasta hoy en el mes en curso y es la suma corrida del gasto diario", () => {
    const r = ritmoDelMes(movs, "2026-12", "2026-12-04", 3_100_000);
    expect(r.dias).toBe(31);
    expect(r.hastaDia).toBe(4);
    expect(r.acumulado).toEqual([150_000, 150_000, 180_000, 180_000]);
    expect(r.porDia).toHaveLength(31);
  });

  it("deja fuera lo extraordinario, los ingresos y otros meses", () => {
    const r = ritmoDelMes(movs, "2026-12", "2026-12-31", 0);
    expect(r.porDia.reduce((s, v) => s + v, 0)).toBe(180_000);
  });

  it("la diferencia compara con el ritmo parejo: 4 de 31 días de 3,1 M son 400 mil", () => {
    const r = ritmoDelMes(movs, "2026-12", "2026-12-04", 3_100_000);
    expect(r.idealHoy).toBeCloseTo(400_000);
    expect(r.diferencia).toBeCloseTo(180_000 - 400_000);
  });

  it("proyecta el cierre solo en el mes en curso y desde el tercer día", () => {
    expect(ritmoDelMes(movs, "2026-12", "2026-12-02", 1).proyeccion).toBeNull();
    expect(ritmoDelMes(movs, "2026-12", "2026-12-04", 1).proyeccion).toBeCloseTo((180_000 / 4) * 31);
    expect(ritmoDelMes(movs, "2026-12", "2027-01-10", 1).proyeccion).toBeNull();
  });

  it("un mes pasado llega al último día; uno futuro no tiene datos", () => {
    expect(ritmoDelMes(movs, "2026-11", "2026-12-04", 1).hastaDia).toBe(30);
    expect(ritmoDelMes(movs, "2027-01", "2026-12-04", 1).acumulado).toEqual([]);
  });

  it("el último punto del acumulado siempre es el total gastado hasta ese día", () => {
    const r = ritmoDelMes(movs, "2026-12", "2026-12-31", 0);
    expect(r.acumulado[r.hastaDia - 1]).toBe(r.porDia.reduce((s, v) => s + v, 0));
  });
});

describe("ideal", () => {
  it("reparte el presupuesto por igual y llega exacto el último día", () => {
    expect(ideal(3_000_000, 30, 30)).toBe(3_000_000);
    expect(ideal(3_000_000, 15, 30)).toBe(1_500_000);
    expect(ideal(3_000_000, 5, 0)).toBe(0);
  });
});

describe("ritmoDelMes y las cuotas", () => {
  it("una cuota pagada no cuenta en el ritmo: el presupuesto de gastos no la incluye", () => {
    const r = ritmoDelMes(
      [gasto("2026-12-04", 300_000, { deuda_id: "nu" }), gasto("2026-12-04", 50_000)],
      "2026-12",
      "2026-12-31",
      1,
    );
    expect(r.porDia[3]).toBe(50_000);
  });
});
