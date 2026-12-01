import { describe, expect, it } from "vitest";
import { calcularFinanzas } from "@/lib/calculos";
import { generarSugerencias, rentabilidadObjetivo, type Formateadores, type Sugerencia } from "@/lib/sugerencias";
import type { Deuda, EstrategiaDeuda, GastoPresupuesto, Ingreso, Meta } from "@/models/dominio";
import { deuda, gasto, ingreso, meta } from "@/pruebas/fabricas";

const fmt: Formateadores = {
  moneda: (n) => `$${Math.round(n)}`,
  meses: (n) => `${n} meses`,
  pct: (n) => `${(n * 100).toFixed(1)} %`,
};

interface Datos {
  ingresos?: Ingreso[];
  gastos?: GastoPresupuesto[];
  deudas?: Deuda[];
  metas?: Meta[];
  estrategia?: EstrategiaDeuda;
  idB?: string | null;
}

/** Calcula las finanzas con los mismos datos que se pasan al motor, para que sean coherentes. */
function generar(d: Datos = {}): Sugerencia[] {
  const ingresos = d.ingresos ?? [];
  const gastos = d.gastos ?? [];
  const deudas = d.deudas ?? [];
  const metas = d.metas ?? [];
  const finanzas = calcularFinanzas({ ingresos, gastos, deudas, metas, idA: "a", idB: d.idB ?? null, reparto: "proporcional" });
  return generarSugerencias({ finanzas, deudas, metas, estrategia: d.estrategia ?? "avalancha", fmt });
}

const ids = (s: Sugerencia[]) => s.map((x) => x.id);
const buscar = (s: Sugerencia[], id: string) => s.find((x) => x.id === id);

const sueldo = (monto: number, usuario = "a") => ingreso({ id: `ing-${usuario}`, usuario_id: usuario, monto });

/** Un hogar con deuda, gastos, metas y desequilibrio, para disparar muchas reglas a la vez. */
function hogarCargado(): Datos {
  return {
    idB: "b",
    ingresos: [sueldo(6_000_000, "a"), sueldo(1_000_000, "b")],
    gastos: [
      gasto({ id: "g1", categoria: "Vivienda", monto: 1_800_000, tipo: "fijo", usuario_id: "a" }),
      gasto({ id: "g2", categoria: "Ocio", monto: 2_500_000, usuario_id: "a" }),
    ],
    deudas: [
      deuda({ id: "d1", nombre: "Tarjeta", saldo: 4_000_000, tasa_ea: 30, cuota: 400_000 }),
      deuda({ id: "d2", nombre: "Moto", saldo: 3_000_000, tasa_ea: 15, cuota: 300_000 }),
      deuda({ id: "d3", nombre: "Crédito ahogado", saldo: 20_000_000, tasa_ea: 40, cuota: 100_000 }),
    ],
    metas: [meta({ id: "m1", nombre: "Viaje", aporte: 300_000, objetivo: 5_000_000 })],
  };
}

describe("generarSugerencias: invariantes", () => {
  it("con datos vacíos no lanza y devuelve una lista vacía", () => {
    expect(generar()).toEqual([]);
  });

  it("no repite ids", () => {
    const s = generar(hogarCargado());
    expect(s.length).toBeGreaterThan(3);
    expect(new Set(ids(s)).size).toBe(s.length);
  });

  it("sale ordenada: la prioridad 1 se atiende primero", () => {
    const prioridades = generar(hogarCargado()).map((s) => s.prioridad);
    expect(prioridades).toEqual([...prioridades].sort((a, b) => a - b));
  });

  it("toda sugerencia trae título, cuerpo, prioridad y tono válidos", () => {
    for (const s of generar(hogarCargado())) {
      expect(s.titulo.length).toBeGreaterThan(0);
      expect(s.cuerpo.length).toBeGreaterThan(0);
      expect([1, 2, 3]).toContain(s.prioridad);
      expect(["ok", "warn", "crit", "neutro"]).toContain(s.tono);
    }
  });

  it("no deja NaN, undefined ni Infinity en los textos", () => {
    for (const s of generar(hogarCargado())) {
      const todo = [s.titulo, s.cuerpo, s.impacto, s.comoSeCalcula].join(" ");
      expect(todo).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it("no muta ni las deudas, ni las metas ni las finanzas", () => {
    const d = hogarCargado();
    const finanzas = calcularFinanzas({ ingresos: d.ingresos!, gastos: d.gastos!, deudas: d.deudas!, metas: d.metas!, idA: "a", idB: "b", reparto: "proporcional" });
    const antes = JSON.stringify([d.deudas, d.metas, finanzas]);
    generarSugerencias({ finanzas, deudas: d.deudas!, metas: d.metas!, estrategia: "bola", fmt });
    expect(JSON.stringify([d.deudas, d.metas, finanzas])).toBe(antes);
  });

  it("es determinista", () => {
    expect(generar(hogarCargado())).toEqual(generar(hogarCargado()));
  });

  it("funciona con las dos estrategias de deuda", () => {
    for (const estrategia of ["avalancha", "bola"] as const) {
      expect(() => generar({ ...hogarCargado(), estrategia })).not.toThrow();
    }
  });
});

describe("generarSugerencias: colchón", () => {
  const base: Datos = {
    ingresos: [sueldo(5_000_000)],
    gastos: [gasto({ monto: 2_000_000, tipo: "fijo" })],
  };

  it("sin fondo pide primero un mes de colchón y dice cuánto falta", () => {
    const s = buscar(generar(base), "colchon-minimo");
    expect(s).toBeDefined();
    expect(s!.prioridad).toBe(1);
    expect(s!.tono).toBe("crit");
    expect(s!.impacto).toContain("$2000000");
  });

  it("con medio mes de colchón sigue faltando el primer mes completo", () => {
    const s = buscar(
      generar({ ...base, metas: [meta({ es_emergencia: true, acumulado: 1_000_000, objetivo: 6_000_000 })] }),
      "colchon-minimo",
    );
    expect(s?.impacto).toContain("$1000000");
  });

  it("entre uno y tres meses sugiere apuntar a tres, no al primero", () => {
    const s = generar({ ...base, metas: [meta({ es_emergencia: true, acumulado: 3_000_000, objetivo: 6_000_000 })] });
    expect(ids(s)).not.toContain("colchon-minimo");
    const tres = buscar(s, "colchon-tres");
    expect(tres).toBeDefined();
    expect(tres!.impacto).toContain("$3000000");
  });

  it("con tres meses o más no hay sugerencia de colchón", () => {
    const s = generar({ ...base, metas: [meta({ es_emergencia: true, acumulado: 7_000_000, objetivo: 12_000_000 })], deudas: [deuda({ saldo: 1_000_000, tasa_ea: 20, cuota: 200_000 })] });
    expect(ids(s)).not.toContain("colchon-minimo");
    expect(ids(s)).not.toContain("colchon-tres");
  });

  it("con seis meses y sin deudas dice que el colchón está de sobra, con el excedente", () => {
    const s = buscar(
      generar({ ...base, metas: [meta({ es_emergencia: true, acumulado: 15_000_000, objetivo: 15_000_000 })] }),
      "colchon-de-sobra",
    );
    expect(s).toBeDefined();
    expect(s!.tono).toBe("ok");
    expect(s!.impacto).toContain("$3000000");
  });

  it("con seis meses pero con deudas no declara el colchón de sobra", () => {
    const s = generar({
      ...base,
      metas: [meta({ es_emergencia: true, acumulado: 15_000_000, objetivo: 15_000_000 })],
      deudas: [deuda({ saldo: 1_000_000, tasa_ea: 20, cuota: 200_000 })],
    });
    expect(ids(s)).not.toContain("colchon-de-sobra");
  });
});

describe("generarSugerencias: dinero sin asignar", () => {
  it("con deuda, el sobrante va como abono: adelanta meses y ahorra intereses", () => {
    const s = buscar(
      generar({
        ingresos: [sueldo(5_000_000)],
        gastos: [gasto({ monto: 2_000_000 })],
        deudas: [deuda({ saldo: 10_000_000, tasa_ea: 25, cuota: 500_000 })],
        metas: [meta({ es_emergencia: true, acumulado: 10_000_000, objetivo: 10_000_000 })],
      }),
      "sobrante-a-deuda",
    );
    expect(s).toBeDefined();
    expect(s!.prioridad).toBe(1);
    expect(s!.cuerpo).toContain("$2500000");
    expect(s!.impacto).toMatch(/menos · \$\d+ de intereses/);
  });

  it("sin deudas, el sobrante se propone para una meta y se proyecta a un año", () => {
    const s = generar({
      ingresos: [sueldo(5_000_000)],
      gastos: [gasto({ monto: 2_000_000 })],
      metas: [meta({ es_emergencia: true, acumulado: 10_000_000, objetivo: 10_000_000 })],
    });
    expect(ids(s)).not.toContain("sobrante-a-deuda");
    const m = buscar(s, "sobrante-a-metas");
    expect(m).toBeDefined();
    expect(m!.prioridad).toBe(2);
    expect(m!.impacto).toBe("$36000000 al año");
  });

  it("si no sobra nada, no hay sugerencia de sobrante", () => {
    const s = generar({ ingresos: [sueldo(2_000_000)], gastos: [gasto({ monto: 2_000_000 })] });
    expect(ids(s)).not.toContain("sobrante-a-deuda");
    expect(ids(s)).not.toContain("sobrante-a-metas");
  });
});

describe("generarSugerencias: ahorro mientras se debe", () => {
  const datos: Datos = {
    ingresos: [sueldo(8_000_000)],
    gastos: [gasto({ monto: 3_000_000 })],
    deudas: [deuda({ nombre: "Tarjeta Oro", saldo: 6_000_000, tasa_ea: 32, cuota: 500_000 })],
    metas: [
      meta({ id: "emerg", es_emergencia: true, acumulado: 20_000_000, aporte: 400_000 }),
      meta({ id: "viaje", nombre: "Viaje", aporte: 300_000 }),
    ],
  };

  it("solo cuenta los aportes a metas que no son el colchón y nombra la deuda más cara", () => {
    const s = buscar(generar(datos), "ahorro-vs-deuda");
    expect(s).toBeDefined();
    expect(s!.cuerpo).toContain("$300000");
    expect(s!.cuerpo).not.toContain("$700000");
    expect(s!.cuerpo).toContain("Tarjeta Oro");
  });

  it("una tasa de 25 % o más lo vuelve crítico y de prioridad 1", () => {
    const s = buscar(generar(datos), "ahorro-vs-deuda")!;
    expect(s.tono).toBe("crit");
    expect(s.prioridad).toBe(1);
  });

  it("una tasa baja lo deja en advertencia de prioridad 2", () => {
    const s = buscar(
      generar({ ...datos, deudas: [deuda({ saldo: 6_000_000, tasa_ea: 12, cuota: 500_000 })] }),
      "ahorro-vs-deuda",
    )!;
    expect(s.tono).toBe("warn");
    expect(s.prioridad).toBe(2);
  });

  it("no aparece si solo se aporta al colchón", () => {
    const s = generar({ ...datos, metas: [meta({ es_emergencia: true, acumulado: 20_000_000, aporte: 400_000 })] });
    expect(ids(s)).not.toContain("ahorro-vs-deuda");
  });

  it("no aparece si no hay deudas con saldo", () => {
    const s = generar({ ...datos, deudas: [deuda({ saldo: 0, tasa_ea: 32, cuota: 0 })] });
    expect(ids(s)).not.toContain("ahorro-vs-deuda");
  });

  it("no aparece si la deuda no cobra interés (no hay rentabilidad que superar)", () => {
    const s = generar({ ...datos, deudas: [deuda({ saldo: 6_000_000, tasa_ea: 0, cuota: 500_000 })] });
    expect(ids(s)).not.toContain("ahorro-vs-deuda");
  });
});

describe("generarSugerencias: cuotas liberadas", () => {
  it("con más de una deuda avisa que la primera en terminar libera su cuota", () => {
    const s = buscar(
      generar({
        ingresos: [sueldo(5_000_000)],
        deudas: [
          deuda({ id: "a", nombre: "Moto", saldo: 1_000_000, tasa_ea: 10, cuota: 250_000 }),
          deuda({ id: "b", nombre: "Tarjeta", saldo: 8_000_000, tasa_ea: 30, cuota: 400_000 }),
        ],
        estrategia: "bola",
      }),
      "cuotas-liberadas",
    );
    expect(s).toBeDefined();
    expect(s!.cuerpo).toContain("Moto");
    expect(s!.impacto).toContain("$250000");
  });

  it("con una sola deuda no aplica", () => {
    const s = generar({ ingresos: [sueldo(5_000_000)], deudas: [deuda({ saldo: 1_000_000, tasa_ea: 10, cuota: 250_000 })] });
    expect(ids(s)).not.toContain("cuotas-liberadas");
  });

  it("una deuda saldada no cuenta como deuda activa", () => {
    const s = generar({
      ingresos: [sueldo(5_000_000)],
      deudas: [
        deuda({ id: "a", saldo: 1_000_000, tasa_ea: 10, cuota: 250_000 }),
        deuda({ id: "b", saldo: 0, tasa_ea: 30, cuota: 400_000 }),
      ],
    });
    expect(ids(s)).not.toContain("cuotas-liberadas");
  });
});

describe("generarSugerencias: gustos y déficit", () => {
  it("avisa cuando los gustos pasan del 30 % del ingreso y cuantifica el exceso", () => {
    const s = buscar(
      generar({
        ingresos: [sueldo(5_000_000)],
        gastos: [gasto({ categoria: "Ocio", monto: 2_000_000 })],
      }),
      "recorte-gustos",
    );
    expect(s).toBeDefined();
    expect(s!.prioridad).toBe(3);
    // 40 % de gustos: el exceso sobre 30 % de 5.000.000 son 500.000.
    expect(s!.cuerpo).toContain("$500000");
    expect(s!.impacto).toBe("$6000000 al año");
  });

  it("con gustos justo en el 30 % no avisa", () => {
    const s = generar({
      ingresos: [sueldo(5_000_000)],
      gastos: [gasto({ categoria: "Ocio", monto: 1_500_000 })],
    });
    expect(ids(s)).not.toContain("recorte-gustos");
  });

  it("gastar más de lo que entra es crítico, de prioridad 1 y cuantifica el déficit", () => {
    const s = generar({ ingresos: [sueldo(2_000_000)], gastos: [gasto({ monto: 2_500_000 })] });
    const d = buscar(s, "gasto-mayor-ingreso");
    expect(d).toBeDefined();
    expect(d!.tono).toBe("crit");
    expect(d!.prioridad).toBe(1);
    expect(d!.impacto).toContain("$500000");
    expect(s[0].prioridad).toBe(1);
  });

  it("sin ingresos no se declara déficit (no hay contra qué compararlo)", () => {
    expect(ids(generar({ gastos: [gasto({ monto: 1_000_000 })] }))).not.toContain("gasto-mayor-ingreso");
  });
});

describe("generarSugerencias: deudas que crecen", () => {
  const ahogada = deuda({ nombre: "Libranza", saldo: 20_000_000, tasa_ea: 40, cuota: 100_000 });

  it("detecta la deuda cuya cuota no cubre los intereses y la nombra", () => {
    const s = buscar(generar({ ingresos: [sueldo(5_000_000)], deudas: [ahogada] }), "cuota-insuficiente");
    expect(s).toBeDefined();
    expect(s!.tono).toBe("crit");
    expect(s!.prioridad).toBe(1);
    expect(s!.cuerpo).toContain("Libranza");
  });

  it("una cuota que sí cubre los intereses no dispara el aviso", () => {
    const sana = deuda({ saldo: 1_000_000, tasa_ea: 20, cuota: 200_000 });
    expect(ids(generar({ ingresos: [sueldo(5_000_000)], deudas: [sana] }))).not.toContain("cuota-insuficiente");
  });

  it("una deuda sin nombre se describe con un texto genérico", () => {
    const s = buscar(generar({ ingresos: [sueldo(5_000_000)], deudas: [{ ...ahogada, nombre: "" }] }), "cuota-insuficiente");
    expect(s!.cuerpo).toContain("una deuda");
  });

  it("no lanza ni inventa cifras cuando la simulación se estanca", () => {
    const s = generar({
      ingresos: [sueldo(5_000_000)],
      gastos: [gasto({ monto: 1_000_000 })],
      deudas: [ahogada],
    });
    // Con la deuda estancada no hay ahorro de intereses que prometer.
    expect(ids(s)).not.toContain("sobrante-a-deuda");
    for (const x of s) expect(x.impacto ?? "").not.toMatch(/NaN|Infinity/);
  });
});

describe("generarSugerencias: reparto", () => {
  const desigual: Datos = {
    idB: "b",
    ingresos: [sueldo(6_000_000, "a"), sueldo(1_000_000, "b")],
    gastos: [
      gasto({ id: "g1", monto: 1_800_000, usuario_id: "a" }),
      gasto({ id: "g2", categoria: "Ocio", monto: 2_500_000, usuario_id: "a" }),
    ],
  };

  it("avisa cuando a uno le queda mucho más margen que al otro", () => {
    const s = buscar(generar(desigual), "reparto-desigual");
    expect(s).toBeDefined();
    expect(s!.prioridad).toBe(3);
    expect(s!.tono).toBe("neutro");
    // A conserva 1.700.000 de 6.000.000 (28,3 %); B 1.000.000 de 1.000.000 (100 %).
    expect(s!.cuerpo).toContain("100.0 %");
    expect(s!.cuerpo).toContain("28.3 %");
  });

  it("sin la pareja unida (idB nulo) no hay sugerencia de reparto", () => {
    expect(ids(generar({ ...desigual, idB: null }))).not.toContain("reparto-desigual");
  });
});

describe("rentabilidadObjetivo", () => {
  it("es la tasa más alta entre las deudas con saldo", () => {
    expect(
      rentabilidadObjetivo([
        deuda({ id: "a", saldo: 1_000_000, tasa_ea: 18 }),
        deuda({ id: "b", saldo: 500_000, tasa_ea: 32 }),
        deuda({ id: "c", saldo: 2_000_000, tasa_ea: 25 }),
      ]),
    ).toBe(32);
  });

  it("ignora las deudas saldadas aunque tengan la tasa más alta", () => {
    expect(
      rentabilidadObjetivo([
        deuda({ id: "a", saldo: 0, tasa_ea: 60 }),
        deuda({ id: "b", saldo: 500_000, tasa_ea: 20 }),
      ]),
    ).toBe(20);
  });

  it("sin deudas, o sin deudas con saldo, es 0", () => {
    expect(rentabilidadObjetivo([])).toBe(0);
    expect(rentabilidadObjetivo([deuda({ saldo: 0, tasa_ea: 30 })])).toBe(0);
  });

  it("no muta la lista y acepta tasas como texto", () => {
    const lista = [deuda({ id: "a", saldo: "1000000" as unknown as number, tasa_ea: "22.5" as unknown as number })];
    const antes = JSON.stringify(lista);
    expect(rentabilidadObjetivo(lista)).toBe(22.5);
    expect(JSON.stringify(lista)).toBe(antes);
  });
});
