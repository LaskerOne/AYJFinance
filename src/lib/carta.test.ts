import { describe, expect, it } from "vitest";
import { escribirCarta, type EntradaCarta } from "@/lib/carta";
import type { CierreMensual } from "@/models/dominio";
import { decision, movimiento } from "@/pruebas/fabricas";

/** No hay fábrica de cierres: se arma aquí, con solo lo que cada prueba declara. */
function cierre(p: Partial<CierreMensual> = {}): CierreMensual {
  return {
    id: "cie",
    hogar_id: "hogar-prueba",
    periodo: "2026-09-01",
    ingresos: 0,
    gastos: 0,
    cuotas: 0,
    ahorro: 0,
    deuda_total: 0,
    por_categoria: {},
    cerrado_en: "2026-10-01T00:00:00Z",
    ...p,
  };
}

function entrada(p: Partial<EntradaCarta> = {}): EntradaCarta {
  return {
    hogar: "Casa",
    cierre: cierre(),
    anterior: null,
    movimientos: [],
    decisiones: [],
    consejo: null,
    etiqueta: (c) => c,
    // Formato sin separadores para que las pruebas busquen la cifra tal cual.
    $: (n) => `$${Math.round(n)}`,
    ...p,
  };
}

const texto = (e: EntradaCarta) => escribirCarta(e).parrafos.join("\n");

describe("escribirCarta: el mes correcto", () => {
  it("nombra cada mes del año en el título según el periodo", () => {
    const nombres = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    nombres.forEach((nombre, i) => {
      const periodo = `2026-${String(i + 1).padStart(2, "0")}-01`;
      expect(escribirCarta(entrada({ cierre: cierre({ periodo }) })).titulo).toBe(`La carta de ${nombre}`);
    });
  });

  it("el balance abre con el mes en mayúscula inicial", () => {
    const c = escribirCarta(entrada({ cierre: cierre({ periodo: "2026-03-01" }) }));
    expect(c.parrafos[0].startsWith("Marzo cerró")).toBe(true);
  });

  it("en el cambio de año, diciembre mira hacia enero", () => {
    const c = escribirCarta(entrada({ cierre: cierre({ periodo: "2026-12-01" }), consejo: "Revisar el presupuesto" }));
    expect(c.titulo).toBe("La carta de diciembre");
    expect(c.parrafos[c.parrafos.length - 1]).toContain("Para enero,");
  });

  it("cada mes mira hacia el siguiente", () => {
    const c = escribirCarta(entrada({ cierre: cierre({ periodo: "2026-09-01" }), consejo: "Ahorrar" }));
    expect(c.parrafos[c.parrafos.length - 1]).toContain("Para octubre,");
  });

  it("al comparar con el mes anterior lo nombra por su periodo (enero tras diciembre)", () => {
    const t = texto(entrada({
      cierre: cierre({ periodo: "2027-01-01", ahorro: 500_000 }),
      anterior: cierre({ periodo: "2026-12-01", ahorro: 100_000 }),
    }));
    expect(t).toContain("Enero cerró");
    expect(t).toContain("mejor que diciembre");
  });
});

describe("escribirCarta: el balance", () => {
  it("incluye ingresos, salidas (gastos + cuotas) y lo que quedó", () => {
    const t = texto(entrada({ cierre: cierre({ ingresos: 5_000_000, gastos: 3_000_000, cuotas: 500_000, ahorro: 1_500_000 }) }));
    expect(t).toContain("$5000000 de ingresos");
    expect(t).toContain("$3500000 de salidas");
    expect(t).toContain("les quedaron $1500000");
  });

  it("con ahorro negativo habla de faltante y no de lo que quedó", () => {
    const t = texto(entrada({ cierre: cierre({ ingresos: 1_000_000, gastos: 1_300_000, ahorro: -300_000 }) }));
    expect(t).toContain("faltaron $300000");
    expect(t).not.toContain("les quedaron");
  });

  it("con ahorro exactamente 0 cuenta como que no faltó nada", () => {
    const t = texto(entrada({ cierre: cierre({ ahorro: 0 }) }));
    expect(t).toContain("les quedaron $0");
  });

  it("compara con el mes anterior solo si la diferencia es de 1.000 o más", () => {
    const base = { periodo: "2026-09-01", ahorro: 500_000 };
    const poco = texto(entrada({ cierre: cierre(base), anterior: cierre({ periodo: "2026-08-01", ahorro: 499_500 }) }));
    expect(poco).not.toContain("mejor que");
    expect(poco).not.toContain("peor que");

    const mucho = texto(entrada({ cierre: cierre(base), anterior: cierre({ periodo: "2026-08-01", ahorro: 200_000 }) }));
    expect(mucho).toContain("Es mejor que agosto, cuando quedaron $200000");
  });

  it("describe el mes anterior deficitario con «faltaron» y dice «peor» cuando empeora", () => {
    const t = texto(entrada({
      cierre: cierre({ periodo: "2026-09-01", ahorro: -100_000 }),
      anterior: cierre({ periodo: "2026-08-01", ahorro: -250_000 }),
    }));
    expect(t).toContain("Es mejor que agosto, cuando faltaron $250000");
    const peor = texto(entrada({
      cierre: cierre({ periodo: "2026-09-01", ahorro: -300_000 }),
      anterior: cierre({ periodo: "2026-08-01", ahorro: 100_000 }),
    }));
    expect(peor).toContain("Es peor que agosto");
  });
});

describe("escribirCarta: en qué se fue", () => {
  const porCategoria = { Vivienda: 1_500_000, Mercado: 500_000, Ocio: 0 };

  it("nombra la categoría que más pesó con su monto y su porcentaje", () => {
    const t = texto(entrada({ cierre: cierre({ por_categoria: porCategoria }), etiqueta: (c) => `Cat ${c}` }));
    expect(t).toContain("Lo que más pesó fue cat vivienda: $1500000, el 75 % del gasto.");
  });

  it("sin categorías o con todas en cero no escribe ese párrafo", () => {
    expect(escribirCarta(entrada()).parrafos).toHaveLength(1);
    expect(escribirCarta(entrada({ cierre: cierre({ por_categoria: { Vivienda: 0 } }) })).parrafos).toHaveLength(1);
  });

  it("tolera por_categoria nulo sin lanzar", () => {
    const c = cierre();
    (c as unknown as { por_categoria: null }).por_categoria = null;
    expect(() => escribirCarta(entrada({ cierre: c }))).not.toThrow();
  });

  it("señala la categoría que más cambió si el cambio es de 50.000 o más", () => {
    const t = texto(entrada({
      cierre: cierre({ periodo: "2026-09-01", por_categoria: { Vivienda: 1_000_000, Ocio: 400_000 } }),
      anterior: cierre({ periodo: "2026-08-01", por_categoria: { Vivienda: 1_000_000, Ocio: 100_000 } }),
    }));
    expect(t).toContain("frente a agosto fue ocio: subió de $100000 a $400000");
  });

  it("dice «bajó» cuando el gasto de la categoría disminuye", () => {
    const t = texto(entrada({
      cierre: cierre({ periodo: "2026-09-01", por_categoria: { Vivienda: 1_000_000, Ocio: 100_000 } }),
      anterior: cierre({ periodo: "2026-08-01", por_categoria: { Vivienda: 1_000_000, Ocio: 400_000 } }),
    }));
    expect(t).toContain("bajó de $400000 a $100000");
  });

  it("no menciona cambios por debajo del umbral de 50.000", () => {
    const t = texto(entrada({
      cierre: cierre({ por_categoria: { Ocio: 130_000 } }),
      anterior: cierre({ periodo: "2026-08-01", por_categoria: { Ocio: 100_000 } }),
    }));
    expect(t).not.toContain("La que más cambió");
  });

  it("una categoría que no existía el mes anterior no cuenta como cambio", () => {
    const t = texto(entrada({
      cierre: cierre({ por_categoria: { Ocio: 900_000 } }),
      anterior: cierre({ periodo: "2026-08-01", por_categoria: {} }),
    }));
    expect(t).not.toContain("La que más cambió");
  });

  it("cuenta un gasto extraordinario y lo nombra con su concepto", () => {
    const t = texto(entrada({
      cierre: cierre({ por_categoria: { Salud: 800_000 } }),
      movimientos: [movimiento({ concepto: "Cirugía de Rocky", monto: 600_000, extraordinario: true })],
    }));
    expect(t).toContain("un gasto extraordinario por $600000: «Cirugía de Rocky»");
  });

  it("con varios extraordinarios suma el total y nombra el mayor", () => {
    const t = texto(entrada({
      cierre: cierre({ por_categoria: { Salud: 800_000 } }),
      movimientos: [
        movimiento({ id: "1", concepto: "Dentista", monto: 200_000, extraordinario: true }),
        movimiento({ id: "2", concepto: "Cirugía", monto: 500_000, extraordinario: true }),
        movimiento({ id: "3", concepto: "Almuerzo", monto: 30_000 }),
      ],
    }));
    expect(t).toContain("2 gastos extraordinarios por $700000, el mayor «Cirugía»");
    expect(t).not.toContain("«Almuerzo»");
  });

  it("los ingresos marcados como extraordinarios no cuentan como gasto extraordinario", () => {
    const t = texto(entrada({
      cierre: cierre({ por_categoria: { Salud: 800_000 } }),
      movimientos: [movimiento({ clase: "ingreso", concepto: "Prima", monto: 1_000_000, extraordinario: true })],
    }));
    expect(t).not.toContain("extraordinario");
  });
});

describe("escribirCarta: deuda y patrimonio", () => {
  it("sin mes anterior y con deuda, dice cuánto deben", () => {
    expect(texto(entrada({ cierre: cierre({ deuda_total: 4_000_000 }) }))).toContain("debiendo $4000000");
  });

  it("sin deuda ni activos ni puntaje no escribe el párrafo", () => {
    expect(escribirCarta(entrada()).parrafos).toHaveLength(1);
  });

  it("dice que la deuda bajó, subió o se mantuvo según el cambio", () => {
    const anterior = cierre({ periodo: "2026-08-01", deuda_total: 5_000_000 });
    expect(texto(entrada({ cierre: cierre({ deuda_total: 4_500_000 }), anterior }))).toContain("La deuda bajó $500000: quedó en $4500000.");
    expect(texto(entrada({ cierre: cierre({ deuda_total: 5_300_000 }), anterior }))).toContain("La deuda subió $300000");
    expect(texto(entrada({ cierre: cierre({ deuda_total: 5_000_500 }), anterior }))).toContain("La deuda se mantuvo en $5000500.");
  });

  it("calcula el patrimonio neto y lo compara con el mes anterior", () => {
    const t = texto(entrada({
      cierre: cierre({ activos_total: 10_000_000, deuda_total: 4_000_000 }),
      anterior: cierre({ periodo: "2026-08-01", activos_total: 8_000_000, deuda_total: 4_500_000 }),
    }));
    expect(t).toContain("patrimonio neto quedó en $6000000, $2500000 más que el mes anterior");
  });

  it("si el patrimonio neto bajó, dice cuánto menos", () => {
    const t = texto(entrada({
      cierre: cierre({ activos_total: 5_000_000, deuda_total: 4_000_000 }),
      anterior: cierre({ periodo: "2026-08-01", activos_total: 8_000_000, deuda_total: 4_000_000 }),
    }));
    expect(t).toContain("$3000000 menos que el mes anterior");
  });

  it("un patrimonio neto negativo se escribe como tal, sin lanzar", () => {
    const t = texto(entrada({ cierre: cierre({ activos_total: 1_000_000, deuda_total: 3_000_000 }) }));
    expect(t).toContain("patrimonio neto quedó en $-2000000");
  });

  it("el puntaje se muestra con su variación respecto al mes anterior", () => {
    const sube = texto(entrada({ cierre: cierre({ puntaje: 70 }), anterior: cierre({ periodo: "2026-08-01", puntaje: 60 }) }));
    expect(sube).toContain("cerró en 70 de 100 (+10)");
    const baja = texto(entrada({ cierre: cierre({ puntaje: 55 }), anterior: cierre({ periodo: "2026-08-01", puntaje: 60 }) }));
    expect(baja).toContain("cerró en 55 de 100 (−5)");
    const igual = texto(entrada({ cierre: cierre({ puntaje: 60 }), anterior: cierre({ periodo: "2026-08-01", puntaje: 60 }) }));
    expect(igual).toContain("cerró en 60 de 100.");
  });

  it("un puntaje de 0 se reporta (no se confunde con ausente)", () => {
    expect(texto(entrada({ cierre: cierre({ puntaje: 0 }) }))).toContain("cerró en 0 de 100");
    expect(texto(entrada({ cierre: cierre({ puntaje: null }) }))).not.toContain("puntaje");
  });
});

describe("escribirCarta: decisiones y consejo", () => {
  it("sin decisiones no hay párrafo de acuerdos", () => {
    expect(texto(entrada())).not.toContain("decisi");
  });

  it("si cumplieron todas lo celebra, en singular o plural", () => {
    const una = texto(entrada({ decisiones: [decision({ cumplida: true })] }));
    expect(una).toContain("Cumplieron todo lo que acordaron: 1 decisión.");
    const dos = texto(entrada({ decisiones: [decision({ id: "1", cumplida: true }), decision({ id: "2", cumplida: true })] }));
    expect(dos).toContain("2 decisiones");
  });

  it("si faltó alguna dice cuántas cumplieron y nombra la pendiente", () => {
    const t = texto(entrada({
      decisiones: [
        decision({ id: "1", texto: "Cancelar Netflix", cumplida: true }),
        decision({ id: "2", texto: "Abonar a la tarjeta", cumplida: false }),
        decision({ id: "3", texto: "Vender la moto", cumplida: false }),
      ],
    }));
    expect(t).toContain("De 3 decisiones cumplieron 1.");
    expect(t).toContain("Quedó pendiente «Abonar a la tarjeta».");
  });

  it("con ninguna cumplida cuenta 0 y no afirma lo contrario", () => {
    const t = texto(entrada({ decisiones: [decision({ texto: "Hacer mercado semanal" })] }));
    expect(t).toContain("De 1 decisión cumplieron 0.");
    expect(t).not.toContain("Cumplieron todo");
  });

  it("el consejo cierra la carta con su primera letra en minúscula", () => {
    const c = escribirCarta(entrada({ consejo: "Abonen a la tarjeta" }));
    expect(c.parrafos[c.parrafos.length - 1]).toBe("Para octubre, lo más importante: abonen a la tarjeta.");
  });

  it("sin consejo no hay párrafo de cierre", () => {
    expect(texto(entrada({ consejo: null }))).not.toContain("lo más importante");
  });
});

describe("escribirCarta: invariantes", () => {
  it("con datos vacíos no lanza y devuelve un título y al menos el balance", () => {
    const c = escribirCarta(entrada());
    expect(c.titulo).toBe("La carta de septiembre");
    expect(c.parrafos.length).toBeGreaterThanOrEqual(1);
    expect(c.parrafos.every((p) => p.trim().length > 0)).toBe(true);
  });

  it("no deja rastros de valores inválidos en el texto", () => {
    const t = texto(entrada({
      cierre: cierre({ ingresos: 2_000_000, gastos: 1_000_000, por_categoria: { Ocio: 10, Otros: 5 } }),
      anterior: cierre({ periodo: "2026-08-01" }),
      decisiones: [decision({ cumplida: true })],
      consejo: "Ahorrar",
    }));
    expect(t).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("no muta la entrada", () => {
    const e = entrada({
      cierre: cierre({ por_categoria: { Ocio: 500_000, Vivienda: 900_000 } }),
      anterior: cierre({ periodo: "2026-08-01", por_categoria: { Ocio: 100_000 } }),
      movimientos: [movimiento({ extraordinario: true, monto: 10 })],
      decisiones: [decision({ cumplida: true })],
      consejo: "Algo",
    });
    const antes = JSON.stringify(e);
    escribirCarta(e);
    expect(JSON.stringify(e)).toBe(antes);
  });

  it("es determinista", () => {
    const e = entrada({ cierre: cierre({ ingresos: 1_000_000 }), consejo: "Algo" });
    expect(escribirCarta(e)).toEqual(escribirCarta(e));
  });

  it("acepta montos como texto (Postgres numeric llega como string)", () => {
    const c = cierre({ ingresos: "3000000" as unknown as number, gastos: "1000000" as unknown as number, ahorro: "2000000" as unknown as number });
    const t = texto(entrada({ cierre: c }));
    expect(t).toContain("$3000000 de ingresos");
    expect(t).toContain("$1000000 de salidas");
  });
});
