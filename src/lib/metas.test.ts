import { describe, expect, it } from "vitest";
import { resumenDeMetas } from "@/lib/metas";
import { meta } from "@/pruebas/fabricas";

describe("resumenDeMetas", () => {
  it("suma lo acumulado y lo buscado entre todas las metas", () => {
    const r = resumenDeMetas(
      [meta({ acumulado: 300_000, objetivo: 1_000_000 }), meta({ acumulado: 200_000, objetivo: 500_000 })],
      0,
    );
    expect(r.acumulado).toBe(500_000);
    expect(r.objetivo).toBe(1_500_000);
  });

  it("solo cuenta como cumplida una meta con objetivo que ya llegó a él", () => {
    const r = resumenDeMetas(
      [
        meta({ acumulado: 1_000_000, objetivo: 1_000_000 }),
        meta({ acumulado: 1_200_000, objetivo: 1_000_000 }),
        meta({ acumulado: 999_999, objetivo: 1_000_000 }),
        // Sin objetivo no hay a dónde llegar: no cuenta aunque tenga ahorro.
        meta({ acumulado: 50_000, objetivo: 0 }),
      ],
      0,
    );
    expect(r.cumplidas).toBe(2);
  });

  it("la proyección empieza en lo acumulado hoy y sube exactamente el aporte cada mes", () => {
    const r = resumenDeMetas([meta({ acumulado: 400_000, objetivo: 2_000_000 })], 100_000);
    expect(r.proyeccion[0]).toBe(400_000);
    for (let i = 1; i < r.proyeccion.length; i++) {
      expect(r.proyeccion[i] - r.proyeccion[i - 1]).toBe(100_000);
    }
  });

  it("el horizonte alcanza a cubrir lo que falta, con dos meses de aire", () => {
    // Faltan 1.600.000 a 100.000 al mes: 16 meses + 2 de aire = 18.
    const r = resumenDeMetas([meta({ acumulado: 400_000, objetivo: 2_000_000 })], 100_000);
    expect(r.proyeccion).toHaveLength(18 + 1);
    expect(r.proyeccion[r.proyeccion.length - 1]).toBeGreaterThanOrEqual(r.objetivo);
  });

  it("el horizonte queda entre 6 y 36 meses para que la gráfica se lea", () => {
    const casi = resumenDeMetas([meta({ acumulado: 990_000, objetivo: 1_000_000 })], 100_000);
    expect(casi.proyeccion).toHaveLength(6 + 1);
    const lejos = resumenDeMetas([meta({ acumulado: 0, objetivo: 100_000_000 })], 100_000);
    expect(lejos.proyeccion).toHaveLength(36 + 1);
  });

  it("sin aporte, muestra doce meses planos", () => {
    const r = resumenDeMetas([meta({ acumulado: 400_000, objetivo: 2_000_000 })], 0);
    expect(r.proyeccion).toHaveLength(12 + 1);
    expect(new Set(r.proyeccion)).toEqual(new Set([400_000]));
  });

  it("sin metas todo es cero y no falla", () => {
    expect(resumenDeMetas([], 0)).toMatchObject({ acumulado: 0, objetivo: 0, cumplidas: 0 });
  });
});
