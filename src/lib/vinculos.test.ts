import { describe, expect, it } from "vitest";
import { capitalDeLaCuota } from "@/lib/deudas";
import { cambiosAlVincular, leerVinculo, valorDeVinculo, vinculoDe } from "@/lib/vinculos";
import { deuda, meta } from "@/pruebas/fabricas";

const nu = deuda({ id: "nu", saldo: 1_500_000, tasa_ea: 28, cuota: 300_000 });
const nequi = deuda({ id: "nequi", saldo: 425_000, tasa_ea: 0, cuota: 100_000 });
const colchon = meta({ id: "col", acumulado: 1_000_000, objetivo: 6_000_000 });
const viaje = meta({ id: "viaje", acumulado: 500_000 });
const deudas = [nu, nequi];
const metas = [colchon, viaje];

describe("valorDeVinculo y leerVinculo", () => {
  it("van y vuelven sin perder nada", () => {
    for (const v of [
      { tipo: "categoria", categoria: "Mercado" },
      { tipo: "deuda", id: "nu" },
      { tipo: "meta", id: "col" },
    ] as const) {
      expect(leerVinculo(valorDeVinculo(v))).toEqual(v);
    }
  });

  it("un valor sin prefijo es una categoría", () => {
    expect(leerVinculo("Ocio")).toEqual({ tipo: "categoria", categoria: "Ocio" });
  });

  it("vinculoDe lee el vínculo actual de un movimiento", () => {
    expect(vinculoDe({ categoria: "Otros", deuda_id: "nu" })).toEqual({ tipo: "deuda", id: "nu" });
    expect(vinculoDe({ categoria: "Otros", meta_id: "col" })).toEqual({ tipo: "meta", id: "col" });
    expect(vinculoDe({ categoria: "Mercado" })).toEqual({ tipo: "categoria", categoria: "Mercado" });
  });
});

describe("cambiosAlVincular", () => {
  it("una cuota nueva baja el saldo en su parte de capital", () => {
    const c = cambiosAlVincular({ categoria: "Otros", monto: 300_000 }, { tipo: "deuda", id: "nu" }, deudas, metas);
    const capital = capitalDeLaCuota(nu, 300_000);
    expect(c.movimiento).toEqual({ categoria: "Otros", deuda_id: "nu", meta_id: null, capital });
    expect(c.deudas).toEqual([{ id: "nu", saldo: 1_500_000 - capital }]);
    expect(c.metas).toEqual([]);
  });

  it("un aporte nuevo sube el acumulado en lo aportado", () => {
    const c = cambiosAlVincular({ categoria: "Otros", monto: 300_000 }, { tipo: "meta", id: "col" }, deudas, metas);
    expect(c.movimiento.meta_id).toBe("col");
    expect(c.metas).toEqual([{ id: "col", acumulado: 1_300_000 }]);
  });

  it("volver a una categoría deshace lo que la cuota le hizo al saldo", () => {
    const c = cambiosAlVincular(
      { categoria: "Otros", monto: 100_000, deuda_id: "nequi", capital: 100_000 },
      { tipo: "categoria", categoria: "Otros" },
      [deuda({ ...nequi, saldo: 325_000 })],
      metas,
    );
    expect(c.movimiento).toEqual({ categoria: "Otros", deuda_id: null, meta_id: null, capital: null });
    expect(c.deudas).toEqual([{ id: "nequi", saldo: 425_000 }]);
  });

  it("pasar de una meta a otra resta en la primera y suma en la segunda", () => {
    const c = cambiosAlVincular(
      { categoria: "Otros", monto: 200_000, meta_id: "col" },
      { tipo: "meta", id: "viaje" },
      deudas,
      [meta({ ...colchon, acumulado: 1_200_000 }), viaje],
    );
    expect(c.metas).toEqual([
      { id: "col", acumulado: 1_000_000 },
      { id: "viaje", acumulado: 700_000 },
    ]);
  });

  it("re-etiquetar a la misma deuda deja el saldo igual que registrarla una vez", () => {
    const primera = cambiosAlVincular({ categoria: "Otros", monto: 300_000 }, { tipo: "deuda", id: "nu" }, deudas, metas);
    const capital = primera.movimiento.capital!;
    const otraVez = cambiosAlVincular(
      { categoria: "Otros", monto: 300_000, deuda_id: "nu", capital },
      { tipo: "deuda", id: "nu" },
      [deuda({ ...nu, saldo: primera.deudas[0].saldo })],
      metas,
    );
    expect(otraVez.deudas).toEqual(primera.deudas);
  });

  it("de una cuota a un aporte: devuelve el saldo y suma a la meta", () => {
    const c = cambiosAlVincular(
      { categoria: "Otros", monto: 100_000, deuda_id: "nequi", capital: 100_000 },
      { tipo: "meta", id: "col" },
      [deuda({ ...nequi, saldo: 325_000 })],
      metas,
    );
    expect(c.deudas).toEqual([{ id: "nequi", saldo: 425_000 }]);
    expect(c.metas).toEqual([{ id: "col", acumulado: 1_100_000 }]);
    expect(c.movimiento.deuda_id).toBeNull();
  });

  it("el acumulado nunca queda negativo", () => {
    const c = cambiosAlVincular(
      { categoria: "Otros", monto: 900_000, meta_id: "viaje" },
      { tipo: "categoria", categoria: "Ocio" },
      deudas,
      metas,
    );
    expect(c.metas).toEqual([{ id: "viaje", acumulado: 0 }]);
  });
});
