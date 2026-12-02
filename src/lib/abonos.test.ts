import { describe, expect, it } from "vitest";
import { abonoParaTerminarEn, escenarioDeAbono, recomendarAbono } from "@/lib/abonos";
import { simularDeudas } from "@/lib/deudas";
import type { Deuda, EstrategiaDeuda } from "@/models/dominio";
import { deuda } from "@/pruebas/fabricas";

const ESTRATEGIAS: EstrategiaDeuda[] = ["avalancha", "bola"];

/** Dos deudas con tasas y tamaños distintos para que la estrategia importe. */
const DEUDAS: Deuda[] = [
  deuda({ id: "tarjeta", saldo: 4_000_000, tasa_ea: 38, cuota: 250_000 }),
  deuda({ id: "libre", saldo: 12_000_000, tasa_ea: 22, cuota: 500_000 }),
];

const esMultiploDe10mil = (v: number) => Math.abs(v / 10_000 - Math.round(v / 10_000)) < 1e-9;

describe("abonoParaTerminarEn", () => {
  it("menos de un mes no tiene respuesta", () => {
    expect(abonoParaTerminarEn(DEUDAS, "avalancha", 0)).toBeNull();
    expect(abonoParaTerminarEn(DEUDAS, "avalancha", -3)).toBeNull();
  });

  it("sin deudas no hace falta abonar nada", () => {
    expect(abonoParaTerminarEn([], "avalancha", 12)).toBe(0);
  });

  it("invariante: con el abono devuelto sí se termina dentro del plazo pedido", () => {
    for (const estrategia of ESTRATEGIAS) {
      for (const meses of [3, 6, 12, 18, 24]) {
        const abono = abonoParaTerminarEn(DEUDAS, estrategia, meses);
        expect(abono).not.toBeNull();
        const s = simularDeudas(DEUDAS, abono!, estrategia, true);
        expect(s.estancado).toBe(false);
        expect(s.meses).toBeLessThanOrEqual(meses);
      }
    }
  });

  it("el abono sale redondeado a 10 000", () => {
    for (const meses of [4, 9, 15]) {
      expect(esMultiploDe10mil(abonoParaTerminarEn(DEUDAS, "avalancha", meses)!)).toBe(true);
    }
  });

  it("invariante: pedir menos meses exige abonar más o igual", () => {
    let anterior = -1;
    for (const meses of [24, 18, 12, 9, 6, 3, 1]) {
      const abono = abonoParaTerminarEn(DEUDAS, "avalancha", meses)!;
      expect(abono).toBeGreaterThanOrEqual(anterior);
      anterior = abono;
    }
  });

  it("es casi mínimo: 20 000 menos ya no alcanza (la bisección corta a 1 000 y se redondea a 10 000)", () => {
    for (const meses of [6, 12, 24]) {
      const abono = abonoParaTerminarEn(DEUDAS, "avalancha", meses)!;
      if (abono <= 20_000) continue;
      const s = simularDeudas(DEUDAS, abono - 20_000, "avalancha", true);
      expect(s.estancado || s.meses > meses).toBe(true);
    }
  });

  it("a un mes basta con abonar el saldo (menos lo que ya cubren las cuotas)", () => {
    const saldo = 16_000_000;
    const abono = abonoParaTerminarEn(DEUDAS, "avalancha", 1)!;
    expect(abono).toBeLessThanOrEqual(saldo + 10_000);
    expect(simularDeudas(DEUDAS, abono, "avalancha", true).meses).toBe(1);
  });

  it("ignora saldos negativos al sumar el techo", () => {
    const conNegativa = [...DEUDAS, deuda({ id: "x", saldo: -500_000, cuota: 0 })];
    expect(abonoParaTerminarEn(conNegativa, "avalancha", 12)).toBe(abonoParaTerminarEn(DEUDAS, "avalancha", 12));
  });

  // El interés del primer mes se cobra antes de abonar: con un techo de solo
  // el saldo, esta deuda sin cuota daba null a un mes aunque se pueda saldar.
  it("a un mes, una deuda sin cuota se salda con el saldo más el interés del primer mes", () => {
    const una = [deuda({ id: "a", saldo: 1_000_000, tasa_ea: 30, cuota: 0 })];
    const abono = abonoParaTerminarEn(una, "avalancha", 1);
    expect(abono).not.toBeNull();
    expect(abono!).toBeGreaterThan(1_000_000);
    expect(simularDeudas(una, abono!, "avalancha", true).meses).toBe(1);
  });
});

describe("recomendarAbono", () => {
  const base = { deudas: DEUDAS, estrategia: "avalancha" as EstrategiaDeuda, libre: 1_000_000, mesesColchon: 3 };

  it("sin deudas vivas no recomienda nada", () => {
    expect(recomendarAbono({ ...base, deudas: [] })).toBeNull();
    expect(recomendarAbono({ ...base, deudas: [deuda({ saldo: 0 }), deuda({ saldo: 0.5 })] })).toBeNull();
  });

  it("la fracción depende del colchón: 40 %, 60 % u 80 %", () => {
    expect(recomendarAbono({ ...base, mesesColchon: 0 })!.fraccion).toBe(0.4);
    expect(recomendarAbono({ ...base, mesesColchon: 0.99 })!.fraccion).toBe(0.4);
    expect(recomendarAbono({ ...base, mesesColchon: 1 })!.fraccion).toBe(0.6);
    expect(recomendarAbono({ ...base, mesesColchon: 2.99 })!.fraccion).toBe(0.6);
    expect(recomendarAbono({ ...base, mesesColchon: 3 })!.fraccion).toBe(0.8);
    expect(recomendarAbono({ ...base, mesesColchon: 12 })!.fraccion).toBe(0.8);
  });

  it("invariante: recomendado nunca supera el máximo ni lo libre, y ambos son múltiplos de 10 000", () => {
    for (const libre of [0, 9_999, 10_000, 123_456, 1_000_000, 2_345_678]) {
      for (const mesesColchon of [0, 1.5, 6]) {
        const r = recomendarAbono({ ...base, libre, mesesColchon })!;
        expect(r.recomendado).toBeLessThanOrEqual(r.maximo);
        expect(r.maximo).toBeLessThanOrEqual(libre);
        expect(r.recomendado).toBeGreaterThanOrEqual(0);
        expect(esMultiploDe10mil(r.recomendado)).toBe(true);
        expect(esMultiploDe10mil(r.maximo)).toBe(true);
      }
    }
  });

  it("ejemplo a mano: libre 1 234 567 con colchón completo", () => {
    // máximo = piso(1 234 567 / 10 000) × 10 000 = 1 230 000
    // recomendado = piso(1 234 567 × 0,8 / 10 000) × 10 000 = piso(98,76) → 980 000
    const r = recomendarAbono({ ...base, libre: 1_234_567 })!;
    expect(r.maximo).toBe(1_230_000);
    expect(r.recomendado).toBe(980_000);
  });

  it("sin plata libre (cero o negativa) no hay abono ni escenarios", () => {
    for (const libre of [0, -250_000]) {
      const r = recomendarAbono({ ...base, libre })!;
      expect(r.recomendado).toBe(0);
      expect(r.maximo).toBe(0);
      expect(r.escenarios).toEqual([]);
    }
  });

  it("los escenarios son crecientes, sin repetidos y solo con abonos positivos", () => {
    const r = recomendarAbono({ ...base, libre: 2_000_000 })!;
    const abonos = r.escenarios.map((e) => e.abono);
    expect(abonos.length).toBeGreaterThan(0);
    expect(new Set(abonos).size).toBe(abonos.length);
    expect(abonos.every((a) => a > 0)).toBe(true);
    expect([...abonos].sort((a, b) => a - b)).toEqual(abonos);
    expect(r.escenarios.map((e) => e.nombre)).toEqual(["Suave", "Recomendado", "Todo lo libre"]);
  });

  it("si recomendado y máximo coinciden (o la mitad es 0) no repite escenarios", () => {
    // libre 10 000 con colchón completo: recomendado = piso(8 000) = 0, máximo 10 000.
    const r = recomendarAbono({ ...base, libre: 10_000 })!;
    expect(r.recomendado).toBe(0);
    expect(r.escenarios.map((e) => e.nombre)).toEqual(["Todo lo libre"]);
  });

  it("invariante: abonar nunca aumenta los intereses ni los meses; más abono ahorra más", () => {
    for (const estrategia of ESTRATEGIAS) {
      const r = recomendarAbono({ ...base, estrategia, libre: 3_000_000 })!;
      let previoAhorro = -1;
      for (const e of r.escenarios) {
        expect(e.interesAhorrado).toBeGreaterThanOrEqual(0);
        expect(e.mesesGanados).toBeGreaterThanOrEqual(0);
        expect(e.meses).toBeLessThanOrEqual(r.base.meses);
        expect(e.intereses).toBeLessThanOrEqual(r.base.intereses + 1e-6);
        expect(e.interesAhorrado).toBeCloseTo(r.base.intereses - e.intereses, 6);
        expect(e.mesesGanados).toBe(r.base.meses - e.meses);
        expect(e.interesAhorrado).toBeGreaterThanOrEqual(previoAhorro);
        previoAhorro = e.interesAhorrado;
      }
    }
  });

  it("el rendimiento es lo ahorrado por cada peso abonado", () => {
    const r = recomendarAbono({ ...base, libre: 1_500_000 })!;
    for (const e of r.escenarios) {
      expect(e.rendimiento).toBeCloseTo(e.interesAhorrado / (e.abono * e.meses), 10);
      expect(e.rendimiento).toBeGreaterThanOrEqual(0);
    }
  });

  it("la base es la simulación con reinversión de cuotas y sin abono extra", () => {
    const r = recomendarAbono(base)!;
    const sim = simularDeudas(DEUDAS, 0, "avalancha", true);
    expect(r.base.meses).toBe(sim.meses);
    expect(r.base.intereses).toBeCloseTo(sim.intereses, 6);
  });

  it("la meta de «la mitad del tiempo» sí se cumple con el abono propuesto", () => {
    for (const estrategia of ESTRATEGIAS) {
      const r = recomendarAbono({ ...base, estrategia })!;
      expect(r.mitad).not.toBeNull();
      expect(r.mitad!.meses).toBe(Math.ceil(r.base.meses / 2));
      const s = simularDeudas(DEUDAS, r.mitad!.abono, estrategia, true);
      expect(s.meses).toBeLessThanOrEqual(r.mitad!.meses);
    }
  });

  it("si la deuda se paga en menos de 4 meses no propone «la mitad»", () => {
    const corta = [deuda({ id: "c", saldo: 900_000, tasa_ea: 20, cuota: 400_000 })];
    const r = recomendarAbono({ ...base, deudas: corta })!;
    expect(r.base.meses).toBeLessThan(4);
    expect(r.mitad).toBeNull();
  });

  it("si las cuotas no cubren los intereses: base estancada, sin escenarios ni mitad", () => {
    const estancada = [deuda({ id: "e", saldo: 10_000_000, tasa_ea: 40, cuota: 10_000 })];
    const r = recomendarAbono({ ...base, deudas: estancada })!;
    expect(r.base.estancado).toBe(true);
    expect(r.escenarios).toEqual([]);
    expect(r.mitad).toBeNull();
    // El abono recomendado sigue calculándose: es plata libre, no depende de la simulación.
    expect(r.recomendado).toBeGreaterThan(0);
  });

  it("tasa 0: cada peso abonado ahorra cero intereses pero sí gana meses", () => {
    const sinInteres = [deuda({ id: "z", saldo: 6_000_000, tasa_ea: 0, cuota: 300_000 })];
    const r = recomendarAbono({ ...base, deudas: sinInteres, libre: 500_000 })!;
    expect(r.base.intereses).toBe(0);
    for (const e of r.escenarios) {
      expect(e.interesAhorrado).toBe(0);
      expect(e.rendimiento).toBe(0);
      expect(e.mesesGanados).toBeGreaterThan(0);
    }
  });

  it("acepta saldos y cuotas que llegan como texto numérico", () => {
    const textos = DEUDAS.map((d) => ({
      ...d,
      saldo: String(d.saldo) as unknown as number,
      cuota: String(d.cuota) as unknown as number,
      tasa_ea: String(d.tasa_ea) as unknown as number,
    }));
    const a = recomendarAbono({ ...base, deudas: textos })!;
    const b = recomendarAbono(base)!;
    expect(a.base.meses).toBe(b.base.meses);
    expect(a.recomendado).toBe(b.recomendado);
    expect(a.mitad).toEqual(b.mitad);
  });

  it("no muta las deudas recibidas", () => {
    const copia = JSON.parse(JSON.stringify(DEUDAS));
    recomendarAbono(base);
    abonoParaTerminarEn(DEUDAS, "bola", 10);
    expect(DEUDAS).toEqual(copia);
  });
});

describe("escenarioDeAbono", () => {
  const deudas = [
    deuda({ id: "a", saldo: 18_000_000, tasa_ea: 24, cuota: 583_000 }),
    deuda({ id: "b", saldo: 2_500_000, tasa_ea: 30, cuota: 150_000 }),
  ];

  it("sin abono no gana meses ni ahorra intereses", () => {
    const e = escenarioDeAbono(deudas, "avalancha", 0);
    expect(e?.mesesGanados).toBe(0);
    expect(e?.interesAhorrado).toBe(0);
  });

  it("abonar más nunca alarga el plazo ni sube los intereses", () => {
    const poco = escenarioDeAbono(deudas, "avalancha", 200_000);
    const mucho = escenarioDeAbono(deudas, "avalancha", 800_000);
    expect(mucho!.meses).toBeLessThanOrEqual(poco!.meses);
    expect(mucho!.intereses).toBeLessThanOrEqual(poco!.intereses);
  });

  it("coincide con el escenario de la recomendación para el mismo monto", () => {
    const r = recomendarAbono({ deudas, estrategia: "avalancha", libre: 960_000, mesesColchon: 6 })!;
    const rec = r.escenarios.find((x) => x.abono === r.recomendado)!;
    const mio = escenarioDeAbono(deudas, "avalancha", r.recomendado)!;
    expect(mio.meses).toBe(rec.meses);
    expect(mio.interesAhorrado).toBeCloseTo(rec.interesAhorrado);
  });

  it("sin deudas vivas no hay escenario", () => {
    expect(escenarioDeAbono([deuda({ saldo: 0, cuota: 100 })], "avalancha", 100_000)).toBeNull();
  });
});
