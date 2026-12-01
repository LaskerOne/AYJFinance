import { describe, expect, it } from "vitest";
import {
  aEA,
  amortizar,
  compararAbono,
  compararCompraCartera,
  compraConTarjeta,
  costoDeDeudas,
  costoEfectivoEA,
  cuotaPara,
  desdeEA,
  type FormaTasa,
} from "@/lib/credito";
import { tasaMensual } from "@/lib/deudas";
import { deuda } from "@/pruebas/fabricas";

/** E.A. cuyo equivalente mes vencido es exactamente 1 %: 1,01^12 − 1. */
const EA_UNO_POR_CIENTO = (Math.pow(1.01, 12) - 1) * 100;
const FORMAS: FormaTasa[] = ["ea", "mv", "nmv", "ntv"];
const TASAS_EA = [0, 1, 5.5, 12, 19.99, 28, 45, 120];

const sumar = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("conversión de tasas", () => {
  it("una E.A. convertida a cualquier forma y de vuelta da la misma E.A.", () => {
    for (const ea of TASAS_EA) {
      const formas = desdeEA(ea);
      for (const f of FORMAS) {
        expect(aEA(formas[f], f)).toBeCloseTo(ea, 8);
      }
    }
  });

  it("con tasa cero todas las formas valen cero", () => {
    expect(desdeEA(0)).toEqual({ ea: 0, mv: 0, nmv: 0, ntv: 0 });
    for (const forma of FORMAS) expect(aEA(0, forma)).toBe(0);
  });

  it("la nominal queda por debajo de la E.A. y capitalizar más seguido la baja más", () => {
    for (const ea of TASAS_EA.filter((t) => t > 0)) {
      const f = desdeEA(ea);
      expect(f.nmv).toBeLessThan(ea);
      expect(f.ntv).toBeLessThan(ea);
      expect(f.nmv).toBeLessThan(f.ntv);
    }
  });

  it("la M.V. compuesta doce veces reproduce la E.A.", () => {
    for (const ea of TASAS_EA) {
      expect(Math.pow(1 + desdeEA(ea).mv / 100, 12)).toBeCloseTo(1 + ea / 100, 10);
    }
  });

  it("la M.V. de desdeEA coincide con tasaMensual de deudas", () => {
    // Dos módulos convierten tasas; si se separan, los cálculos se descuadran.
    for (const ea of TASAS_EA) {
      expect(desdeEA(ea).mv / 100).toBeCloseTo(tasaMensual(ea), 12);
    }
  });

  it("ejemplos a mano", () => {
    // 1 % M.V. → 1,01^12 − 1 = 12,6825 % E.A.
    expect(aEA(1, "mv")).toBeCloseTo(12.6825, 4);
    // 12 % N.M.V. = 1 % mensual → la misma E.A. de arriba.
    expect(aEA(12, "nmv")).toBeCloseTo(12.6825, 4);
    // 12 % N.T.V. = 3 % trimestral → 1,03^4 − 1 = 12,550881 %.
    expect(aEA(12, "ntv")).toBeCloseTo(12.550881, 5);
    expect(aEA(12, "ea")).toBe(12);
  });
});

describe("cuotaPara", () => {
  it("con tasa 0 es saldo / plazo", () => {
    expect(cuotaPara(1_200_000, 0, 12)).toBe(100_000);
    expect(cuotaPara(1_000, 0, 3)).toBeCloseTo(333.3333, 4);
  });

  it("plazo cero o negativo: se paga todo de una vez", () => {
    expect(cuotaPara(5_000, 0.01, 0)).toBe(5_000);
    expect(cuotaPara(5_000, 0.01, -3)).toBe(5_000);
  });

  it("saldo cero da cuota cero", () => {
    expect(cuotaPara(0, 0.02, 24)).toBe(0);
    expect(cuotaPara(0, 0, 24)).toBe(0);
  });

  it("con interés la cuota supera saldo / plazo y baja al alargar el plazo", () => {
    const im = tasaMensual(28);
    let anterior = Infinity;
    for (const n of [6, 12, 24, 48, 120]) {
      const c = cuotaPara(10_000_000, im, n);
      expect(c).toBeGreaterThan(10_000_000 / n);
      expect(c).toBeLessThan(anterior);
      anterior = c;
    }
  });

  it("la cuota siempre cubre el interés del primer mes", () => {
    for (const ea of TASAS_EA) {
      const im = tasaMensual(ea);
      expect(cuotaPara(1_000_000, im, 360)).toBeGreaterThan(1_000_000 * im);
    }
  });

  it("ejemplo a mano: 1 000 000 al 1 % mensual a 12 meses", () => {
    // Anualidad: 1 000 000 × 0,01 / (1 − 1,01^-12) = 88 848,79.
    expect(cuotaPara(1_000_000, 0.01, 12)).toBeCloseTo(88_848.79, 2);
  });
});

describe("amortizar", () => {
  it("sin saldo no hay nada que pagar", () => {
    const a = amortizar(0, 100, 0.02, 50);
    expect(a).toMatchObject({ meses: 0, intereses: 0, cargos: 0, totalPagado: 0, estancado: false });
    expect(a.pagos).toEqual([]);
  });

  it("un saldo de medio peso o menos también cuenta como saldado", () => {
    expect(amortizar(0.5, 100, 0.02).meses).toBe(0);
  });

  it("con una cuota igual al interés queda estancado e infinito", () => {
    const im = 0.02;
    const a = amortizar(1_000_000, 1_000_000 * im, im);
    expect(a.estancado).toBe(true);
    expect(a.meses).toBe(Infinity);
    expect(a.totalPagado).toBe(Infinity);
  });

  it("cuota cero con saldo vivo es estancamiento, incluso a tasa cero", () => {
    expect(amortizar(1_000, 0, 0).estancado).toBe(true);
  });

  it("sin interés: la cuota se repite y el último pago es lo que falta", () => {
    const a = amortizar(1_000, 300, 0);
    expect(a.pagos).toEqual([300, 300, 300, 100]);
    expect(a.meses).toBe(4);
    expect(a.intereses).toBe(0);
    expect(a.totalPagado).toBe(1_000);
  });

  it("los cargos mensuales se suman a cada pago y se cuentan aparte", () => {
    const a = amortizar(1_000, 300, 0, 10);
    expect(a.pagos).toEqual([310, 310, 310, 110]);
    expect(a.cargos).toBe(40);
    expect(a.totalPagado).toBe(1_040);
  });

  it("invariante: lo pagado = saldo + intereses + cargos", () => {
    for (const ea of TASAS_EA) {
      const im = tasaMensual(ea);
      const saldo = 8_000_000;
      const cuota = cuotaPara(saldo, im, 36) * 1.05;
      const a = amortizar(saldo, cuota, im, 12_000);
      expect(a.estancado).toBe(false);
      expect(a.totalPagado).toBeCloseTo(saldo + a.intereses + a.cargos, 4);
      expect(a.totalPagado).toBeCloseTo(sumar(a.pagos), 6);
    }
  });

  it("con la cuota de cuotaPara termina en el plazo pedido", () => {
    const im = tasaMensual(EA_UNO_POR_CIENTO);
    const a = amortizar(1_000_000, cuotaPara(1_000_000, im, 12), im);
    expect(a.meses).toBe(12);
    // 12 cuotas de 88 848,79 menos el capital: intereses ≈ 66 185,48.
    expect(a.intereses).toBeCloseTo(12 * 88_848.79 - 1_000_000, 0);
  });

  it("pagar más cuota nunca sube los intereses ni los meses", () => {
    const im = tasaMensual(30);
    const base = cuotaPara(5_000_000, im, 24);
    let intereses = Infinity;
    let meses = Infinity;
    for (const factor of [1, 1.25, 1.5, 2, 4]) {
      const a = amortizar(5_000_000, base * factor, im);
      expect(a.intereses).toBeLessThanOrEqual(intereses + 1e-6);
      expect(a.meses).toBeLessThanOrEqual(meses);
      intereses = a.intereses;
      meses = a.meses;
    }
  });

  it("el tope de 600 meses evita el bucle infinito con una cuota apenas suficiente", () => {
    const im = 0.01;
    const a = amortizar(1_000_000, 1_000_000 * im + 1, im);
    expect(a.estancado).toBe(false);
    expect(a.meses).toBeLessThanOrEqual(600);
  });
});

describe("costoEfectivoEA", () => {
  it("sin saldo o sin pagos no hay costo que medir", () => {
    expect(costoEfectivoEA(0, [100])).toBeNull();
    expect(costoEfectivoEA(-5, [100])).toBeNull();
    expect(costoEfectivoEA(1_000, [])).toBeNull();
  });

  it("si lo que se paga no supera lo recibido, el costo es 0", () => {
    expect(costoEfectivoEA(1_000, [300, 300, 300])).toBe(0);
  });

  it("sin cargos recupera la tasa pactada, para cualquier tasa y plazo", () => {
    for (const ea of TASAS_EA.filter((t) => t > 0)) {
      const im = tasaMensual(ea);
      for (const n of [6, 24, 60]) {
        const a = amortizar(3_000_000, cuotaPara(3_000_000, im, n), im);
        expect(costoEfectivoEA(3_000_000, a.pagos)).toBeCloseTo(ea, 4);
      }
    }
  });

  it("con cargos el costo efectivo supera al de la misma deuda sin cargos", () => {
    const im = tasaMensual(20);
    const cuota = cuotaPara(4_000_000, im, 24);
    const sin = costoEfectivoEA(4_000_000, amortizar(4_000_000, cuota, im).pagos)!;
    const con = costoEfectivoEA(4_000_000, amortizar(4_000_000, cuota, im, 15_000).pagos)!;
    expect(con).toBeGreaterThan(sin);
  });

  it("más cargos, más costo (monotonía)", () => {
    const im = tasaMensual(18);
    const cuota = cuotaPara(2_000_000, im, 12);
    let anterior = -1;
    for (const cargo of [0, 5_000, 10_000, 30_000]) {
      const c = costoEfectivoEA(2_000_000, amortizar(2_000_000, cuota, im, cargo).pagos)!;
      expect(c).toBeGreaterThan(anterior);
      anterior = c;
    }
  });
});

describe("costoDeDeudas", () => {
  it("ignora las deudas saldadas", () => {
    const r = costoDeDeudas([deuda({ id: "a", saldo: 0 }), deuda({ id: "b", saldo: 0.4 })]);
    expect(r).toEqual([]);
  });

  it("una deuda estancada no tiene costo efectivo", () => {
    const [c] = costoDeDeudas([deuda({ saldo: 1_000_000, tasa_ea: 30, cuota: 1_000 })]);
    expect(c.restante.estancado).toBe(true);
    expect(c.efectivaEA).toBeNull();
  });

  it("sin cargos la efectiva coincide con la pactada; con cargos la supera", () => {
    const base = { saldo: 3_000_000, tasa_ea: 24, cuota: 200_000 };
    const [sin] = costoDeDeudas([deuda(base)]);
    const [con] = costoDeDeudas([deuda({ ...base, seguro_mensual: 8_000, cuota_manejo: 12_000 })]);
    expect(sin.efectivaEA).toBeCloseTo(24, 3);
    expect(con.cargos).toBe(20_000);
    expect(con.efectivaEA!).toBeGreaterThan(con.pactadaEA);
  });

  it("acepta valores numéricos que llegan como texto", () => {
    const d = deuda({
      saldo: "1000000" as unknown as number,
      cuota: "100000" as unknown as number,
      tasa_ea: "0" as unknown as number,
      seguro_mensual: "5000" as unknown as number,
    });
    const [c] = costoDeDeudas([d]);
    expect(c.restante.meses).toBe(10);
    expect(c.cargos).toBe(5_000);
    expect(c.pactadaEA).toBe(0);
  });
});

describe("compararAbono", () => {
  const d = deuda({ saldo: 10_000_000, tasa_ea: 28, cuota: 500_000 });

  it("abono cero deja el plazo igual y la cuota casi igual", () => {
    const r = compararAbono(d, 0);
    expect(r.reducePlazo.intereses).toBeCloseTo(r.sinAbono.intereses, 6);
    expect(r.reducePlazo.meses).toBe(r.sinAbono.meses);
    expect(r.reduceCuota.meses).toBeLessThanOrEqual(r.sinAbono.meses);
    // La cuota recalculada es la que sale con el plazo redondeado hacia arriba.
    expect(r.nuevaCuota).toBeLessThanOrEqual(500_000);
  });

  it("invariante: abonar a capital nunca aumenta los intereses, de ninguna forma", () => {
    let prevPlazo = Infinity;
    let prevCuota = Infinity;
    for (const abono of [500_000, 2_000_000, 5_000_000, 9_000_000]) {
      const r = compararAbono(d, abono);
      expect(r.reducePlazo.intereses).toBeLessThanOrEqual(prevPlazo + 1e-6);
      expect(r.reduceCuota.intereses).toBeLessThanOrEqual(prevCuota + 1e-6);
      expect(r.reducePlazo.intereses).toBeLessThanOrEqual(r.sinAbono.intereses + 1e-6);
      expect(r.reduceCuota.intereses).toBeLessThanOrEqual(r.sinAbono.intereses + 1e-6);
      prevPlazo = r.reducePlazo.intereses;
      prevCuota = r.reduceCuota.intereses;
    }
  });

  // Con abono 0 el plazo se redondea hacia arriba y la «cuota nueva» sale más
  // baja que la real, así que "reducir cuota" cobra más intereses que seguir
  // igual. Es un artefacto del redondeo, no de abonar; se fija para notarlo.
  it("con abono 0, reducir cuota por el redondeo del plazo cobra un poco más de interés", () => {
    const r = compararAbono(d, 0);
    expect(r.reduceCuota.intereses).toBeGreaterThan(r.sinAbono.intereses);
  });

  it("reducir plazo ahorra al menos tanto interés como reducir cuota", () => {
    // Mantener la cuota alta amortiza más rápido: por eso se ofrecen las dos.
    for (const abono of [1_000_000, 4_000_000]) {
      const r = compararAbono(d, abono);
      expect(r.reducePlazo.intereses).toBeLessThanOrEqual(r.reduceCuota.intereses + 1e-6);
      expect(r.reducePlazo.meses).toBeLessThanOrEqual(r.reduceCuota.meses);
    }
  });

  it("reducir cuota conserva el plazo original (±1 mes) y baja la cuota", () => {
    const r = compararAbono(d, 3_000_000);
    expect(r.nuevaCuota).toBeLessThan(500_000);
    expect(r.reduceCuota.meses).toBeLessThanOrEqual(r.sinAbono.meses);
    expect(r.reduceCuota.meses).toBeGreaterThanOrEqual(r.sinAbono.meses - 1);
  });

  it("un abono mayor al saldo salda todo sin números negativos", () => {
    const r = compararAbono(d, 50_000_000);
    expect(r.reducePlazo.meses).toBe(0);
    expect(r.reduceCuota.meses).toBe(0);
    expect(r.nuevaCuota).toBe(0);
    expect(r.reducePlazo.totalPagado).toBe(0);
  });

  it("una deuda estancada: la cuota nueva se queda en la actual", () => {
    const e = deuda({ saldo: 10_000_000, tasa_ea: 40, cuota: 1_000 });
    const r = compararAbono(e, 1_000_000);
    expect(r.sinAbono.estancado).toBe(true);
    expect(r.nuevaCuota).toBe(1_000);
  });

  it("tasa cero: el abono recorta meses exactos", () => {
    const e = deuda({ saldo: 1_200_000, tasa_ea: 0, cuota: 100_000 });
    const r = compararAbono(e, 600_000);
    expect(r.sinAbono.meses).toBe(12);
    expect(r.reducePlazo.meses).toBe(6);
    expect(r.nuevaCuota).toBeCloseTo(50_000, 6);
    expect(r.reduceCuota.meses).toBe(12);
  });
});

describe("compararCompraCartera", () => {
  const deudas = [
    deuda({ id: "t", saldo: 6_000_000, tasa_ea: 36, cuota: 400_000 }),
    deuda({ id: "c", saldo: 4_000_000, tasa_ea: 28, cuota: 250_000 }),
  ];
  const limpia = { ea: 20, plazo: 36, costosIniciales: 0, seguroMensual: 0 };

  it("el saldo es la suma de los saldos y la cuota de hoy suma cuotas y cargos", () => {
    const r = compararCompraCartera(
      [...deudas, deuda({ id: "x", saldo: 1_000_000, cuota: 100_000, seguro_mensual: 7_000, cuota_manejo: 3_000 })],
      limpia,
    );
    expect(r.saldo).toBe(11_000_000);
    expect(r.hoy.cuota).toBe(400_000 + 250_000 + 100_000 + 10_000);
  });

  it("sin costos ni seguro, la efectiva de la oferta es su tasa y el costo = total − saldo", () => {
    const r = compararCompraCartera(deudas, limpia);
    expect(r.nueva.efectivaEA).toBeCloseTo(20, 3);
    expect(r.nueva.meses).toBe(36);
    expect(r.nueva.costo).toBeCloseTo(r.nueva.totalPagado - r.saldo, 6);
    expect(r.nueva.costo).toBeGreaterThan(0);
  });

  it("los costos iniciales y el seguro encarecen la oferta", () => {
    const cargada = compararCompraCartera(deudas, { ...limpia, costosIniciales: 300_000, seguroMensual: 9_000 });
    const base = compararCompraCartera(deudas, limpia);
    expect(cargada.nueva.efectivaEA!).toBeGreaterThan(base.nueva.efectivaEA!);
    expect(cargada.nueva.totalPagado).toBeGreaterThan(base.nueva.totalPagado);
    expect(cargada.nueva.cuota).toBeCloseTo(base.nueva.cuota + 9_000, 6);
  });

  it("alargar el plazo baja la cuota pero sube el costo total", () => {
    const corto = compararCompraCartera(deudas, { ...limpia, ea: 15, plazo: 24 });
    const largo = compararCompraCartera(deudas, { ...limpia, ea: 15, plazo: 60 });
    expect(largo.nueva.cuota).toBeLessThan(corto.nueva.cuota);
    expect(largo.nueva.costo).toBeGreaterThan(corto.nueva.costo);
  });

  it("a una tasa menor y el mismo ritmo de pago, el costo total baja", () => {
    const r = compararCompraCartera(deudas, { ...limpia, ea: 15, plazo: 24 });
    expect(r.nueva.costo).toBeLessThan(r.hoy.costo);
  });

  it("sin deudas: todo en cero y sin efectiva", () => {
    const r = compararCompraCartera([], { ...limpia, plazo: 12 });
    expect(r.saldo).toBe(0);
    expect(r.hoy).toMatchObject({ cuota: 0, meses: 0, totalPagado: 0, costo: 0, estancado: false });
    expect(r.nueva.efectivaEA).toBeNull();
  });

  it("si alguna deuda de hoy está estancada lo marca", () => {
    const r = compararCompraCartera([deuda({ saldo: 5_000_000, tasa_ea: 40, cuota: 10_000 })], { ...limpia, plazo: 24 });
    expect(r.hoy.estancado).toBe(true);
    expect(r.hoy.meses).toBe(Infinity);
  });
});

describe("compraConTarjeta", () => {
  it("a una cuota (o menos) no cobra intereses", () => {
    for (const n of [1, 0, -2]) {
      expect(compraConTarjeta(500_000, 30, n)).toEqual({
        intereses: 0,
        primeraCuota: 500_000,
        ultimaCuota: 500_000,
        total: 500_000,
      });
    }
  });

  it("con tasa 0 el total es el monto y las cuotas son monto / n", () => {
    const r = compraConTarjeta(1_200_000, 0, 12);
    expect(r.intereses).toBe(0);
    expect(r.total).toBe(1_200_000);
    expect(r.primeraCuota).toBeCloseTo(100_000, 6);
    expect(r.ultimaCuota).toBeCloseTo(100_000, 6);
  });

  it("ejemplo a mano: 1 200 000 al 1 % mensual en 12 cuotas", () => {
    // Intereses = monto × im × (n+1)/2 = 1 200 000 × 0,01 × 6,5 = 78 000.
    // Primera = 100 000 + 12 000; última = 100 000 + 1 000.
    const r = compraConTarjeta(1_200_000, EA_UNO_POR_CIENTO, 12);
    expect(r.intereses).toBeCloseTo(78_000, 4);
    expect(r.primeraCuota).toBeCloseTo(112_000, 4);
    expect(r.ultimaCuota).toBeCloseTo(101_000, 4);
    expect(r.total).toBeCloseTo(1_278_000, 4);
  });

  it("invariante: los intereses son la suma del interés sobre el saldo de cada mes", () => {
    for (const ea of TASAS_EA) {
      for (const n of [2, 6, 12, 36]) {
        const monto = 2_400_000;
        const im = tasaMensual(ea);
        let aMano = 0;
        for (let k = 0; k < n; k++) aMano += (monto - (k * monto) / n) * im;
        expect(compraConTarjeta(monto, ea, n).intereses).toBeCloseTo(aMano, 4);
      }
    }
  });

  it("más cuotas, más intereses y una primera cuota menor", () => {
    let intereses = -1;
    let primera = Infinity;
    for (const n of [2, 3, 6, 12, 24, 36]) {
      const r = compraConTarjeta(3_000_000, 25, n);
      expect(r.intereses).toBeGreaterThan(intereses);
      expect(r.primeraCuota).toBeLessThan(primera);
      expect(r.ultimaCuota).toBeLessThanOrEqual(r.primeraCuota);
      intereses = r.intereses;
      primera = r.primeraCuota;
    }
  });
});
