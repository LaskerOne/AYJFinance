import { describe, expect, it } from "vitest";
import { calcularFinanzas } from "@/lib/calculos";
import { resumenPatrimonio } from "@/lib/patrimonio";
import { puntajeSalud } from "@/lib/salud";
import { EJEMPLOS, leerMonto, leerPlazo, normalizar, responder, type ContextoPregunta } from "@/lib/preguntas";
import type { Activo, Deuda, GastoPresupuesto, Hogar, Ingreso, Meta, Movimiento } from "@/models/dominio";
import { activo, deuda, gasto, hogar, ingreso, meta, movimiento } from "@/pruebas/fabricas";

/** Septiembre de 2026: la fecha se fija siempre, nunca se usa la del sistema. */
const HOY = new Date(2026, 8, 20);

interface Datos {
  ingresos?: Ingreso[];
  gastos?: GastoPresupuesto[];
  deudas?: Deuda[];
  metas?: Meta[];
  activos?: Activo[];
  movimientos?: Movimiento[];
  hogar?: Hogar | null;
  nivel?: string | null;
  hoy?: Date;
}

function contexto(d: Datos = {}): ContextoPregunta {
  const ingresos = d.ingresos ?? [ingreso({ usuario_id: "a", monto: 5_000_000 })];
  const gastos = d.gastos ?? [];
  const deudas = d.deudas ?? [];
  const metas = d.metas ?? [];
  const f = calcularFinanzas({ ingresos, gastos, deudas, metas, idA: "a", idB: null, reparto: "proporcional" });
  const resumen = resumenPatrimonio(d.activos ?? [], deudas);
  return {
    f,
    movimientos: d.movimientos ?? [],
    gastos,
    deudas,
    hogar: d.hogar === undefined ? hogar() : d.hogar,
    resumen,
    puntaje: puntajeSalud(f, resumen),
    nivel: d.nivel === undefined ? "Primeros pasos" : d.nivel,
    etiqueta: (c) => c,
    // Sin separadores de miles: las pruebas buscan la cifra tal cual.
    $: (n) => `$${Math.round(n)}`,
    meses: (n) => `${n} meses`,
    hoy: d.hoy ?? HOY,
  };
}

const todo = (r: ReturnType<typeof responder>) => [r.titulo, ...r.lineas].join("\n");

describe("normalizar", () => {
  it("quita tildes, mayúsculas y signos de pregunta", () => {
    expect(normalizar("¿Cuánto LLEVAMOS gastado?")).toBe("cuanto llevamos gastado");
  });

  it("colapsa espacios y recorta", () => {
    expect(normalizar("  hola    mundo  ")).toBe("hola mundo");
  });

  it("es idempotente", () => {
    const una = normalizar("¡Qué pasa si abonamos 300 mil más!");
    expect(normalizar(una)).toBe(una);
  });

  it("conserva la ñ como n (sin tilde combinada) y no deja signos", () => {
    expect(normalizar("¿En un año?")).toBe("en un ano");
  });
});

describe("leerMonto", () => {
  it("lee «mil», «k» y «millones» con decimales", () => {
    expect(leerMonto("800 mil")).toBe(800_000);
    expect(leerMonto("500k")).toBe(500_000);
    expect(leerMonto("1,5 millones")).toBe(1_500_000);
    expect(leerMonto("2 palos")).toBe(2_000_000);
    expect(leerMonto("3 millones")).toBe(3_000_000);
  });

  it("lee «medio millón»", () => {
    expect(leerMonto("medio millón")).toBe(500_000);
  });

  it("lee cifras con separadores de miles y con signo de pesos", () => {
    expect(leerMonto("$2.000.000")).toBe(2_000_000);
    expect(leerMonto("1,200,000")).toBe(1_200_000);
    expect(leerMonto("2000000")).toBe(2_000_000);
  });

  it("un número chico suelto no es un monto", () => {
    expect(leerMonto("en 6 meses")).toBeNull();
    expect(leerMonto("500")).toBeNull();
  });

  it("sin cifra devuelve null", () => {
    expect(leerMonto("")).toBeNull();
    expect(leerMonto("¿Cómo vamos?")).toBeNull();
  });

  it("encuentra el monto aunque venga con tildes y mayúsculas", () => {
    expect(leerMonto("¿PODEMOS GASTAR 800 MIL?")).toBe(800_000);
  });
});

describe("leerPlazo", () => {
  it("lee meses y años explícitos", () => {
    expect(leerPlazo("en 6 meses", HOY)).toBe(6);
    expect(leerPlazo("en 2 años", HOY)).toBe(24);
    expect(leerPlazo("en un año", HOY)).toBe(12);
    expect(leerPlazo("en 1 año", HOY)).toBe(12);
    expect(leerPlazo("en un mes", HOY)).toBe(1);
  });

  it("para un mes del año cuenta los meses que faltan desde hoy", () => {
    // Hoy es septiembre: diciembre queda a 3 meses.
    expect(leerPlazo("para diciembre", HOY)).toBe(3);
  });

  it("cruza el cambio de año: desde noviembre, «para febrero» son 3 meses", () => {
    expect(leerPlazo("para febrero", new Date(2026, 10, 5))).toBe(3);
  });

  it("el mes en curso significa dentro de un año, no cero", () => {
    expect(leerPlazo("para septiembre", HOY)).toBe(12);
  });

  it("sin plazo devuelve null", () => {
    expect(leerPlazo("queremos ahorrar 3 millones", HOY)).toBeNull();
  });
});

describe("responder: invariantes", () => {
  const preguntas = [
    ...EJEMPLOS,
    "",
    "   ",
    "asdfgh",
    "¿Cuánto nos queda?",
    "¿Y el colchón?",
    "¿Cuánto tenemos?",
    "¿Qué pasa si abonamos medio millón de una vez?",
  ];

  it("cada ejemplo publicado se entiende y devuelve título y al menos una línea", () => {
    const datos = {
      deudas: [deuda({ saldo: 5_000_000, tasa_ea: 25, cuota: 400_000 })],
      gastos: [gasto({ monto: 2_000_000 })],
    };
    for (const e of EJEMPLOS) {
      const r = responder(e, contexto(datos));
      expect(r.entendida, e).toBe(true);
      expect(r.titulo.length, e).toBeGreaterThan(0);
      expect(r.lineas.length, e).toBeGreaterThan(0);
    }
  });

  it("nunca lanza, ni siquiera con datos vacíos o sin hogar", () => {
    for (const p of preguntas) {
      expect(() => responder(p, contexto({ ingresos: [], hogar: null }))).not.toThrow();
      expect(() => responder(p, contexto())).not.toThrow();
    }
  });

  it("no deja NaN, undefined ni Infinity en ninguna respuesta", () => {
    const datos = [
      contexto({ ingresos: [], hogar: null }),
      contexto({ deudas: [deuda({ saldo: 3_000_000, tasa_ea: 20, cuota: 300_000 })], gastos: [gasto({ monto: 1_000_000 })] }),
    ];
    for (const c of datos) {
      for (const p of preguntas) expect(todo(responder(p, c)), p).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it("el tono siempre es uno de los cuatro válidos", () => {
    for (const p of preguntas) expect(["ok", "warn", "crit", "neutro"]).toContain(responder(p, contexto()).tono);
  });

  it("es determinista y no muta el contexto", () => {
    const c = contexto({ deudas: [deuda({ saldo: 3_000_000, tasa_ea: 20, cuota: 300_000 })] });
    const antes = JSON.stringify(c);
    const a = responder("¿Qué pasa si abonamos 200 mil más al mes?", c);
    expect(responder("¿Qué pasa si abonamos 200 mil más al mes?", c)).toEqual(a);
    expect(JSON.stringify(c)).toBe(antes);
  });

  it("ignora mayúsculas, tildes y signos al reconocer la pregunta", () => {
    const c = contexto();
    expect(responder("COMO VAMOS", c).titulo).toBe(responder("¿Cómo vamos?", c).titulo);
  });
});

describe("responder: lo que no entiende", () => {
  it("lo dice, marca entendida en falso y ofrece lo que sí sabe", () => {
    const r = responder("blablabla", contexto());
    expect(r.entendida).toBe(false);
    expect(r.titulo).toMatch(/no la sé/i);
    expect(r.ir).toBeUndefined();
    expect(r.lineas.join(" ")).toContain("Sé responder");
  });

  it("si pide algo con dinero pero sin cifra, pide el monto", () => {
    const r = responder("¿Podemos gastar en un viaje?", contexto());
    expect(r.entendida).toBe(false);
    expect(r.lineas.join(" ")).toContain("monto");
  });

  it("una cadena vacía no se entiende", () => {
    expect(responder("", contexto()).entendida).toBe(false);
  });
});

describe("responder: ¿podemos gastar X?", () => {
  // Ingreso 5.000.000 y gastos 2.000.000: libre 3.000.000, fondo 0.
  const base = { gastos: [gasto({ monto: 2_000_000 })] };

  it("si cabe en lo libre responde que sí, en tono ok", () => {
    const r = responder("¿Podemos gastar 800 mil en un viaje?", contexto(base));
    expect(r.tono).toBe("ok");
    expect(r.titulo).toMatch(/^Sí/);
    expect(todo(r)).toContain("$3000000");
  });

  it("si supera lo libre pero cabe en lo disponible, pide pausar aportes a metas", () => {
    const c = contexto({ ...base, metas: [meta({ aporte: 1_000_000 })] });
    // Libre 2.000.000; disponible 3.000.000.
    const r = responder("¿Podemos gastar 2,5 millones en un viaje?", c);
    expect(r.tono).toBe("warn");
    expect(r.titulo).toContain("pausando aportes");
    expect(todo(r)).toContain("$500000");
  });

  it("si solo se puede con el colchón, lo dice y muestra cómo queda", () => {
    const c = contexto({ ...base, metas: [meta({ es_emergencia: true, acumulado: 10_000_000 })] });
    const r = responder("¿Podemos gastar 4 millones en un viaje?", c);
    expect(r.tono).toBe("warn");
    expect(r.titulo).toContain("colchón");
  });

  it("si no alcanza de ninguna forma, es crítico y menciona el costo con tarjeta", () => {
    const r = responder("¿Podemos gastar 20 millones en un viaje?", contexto(base));
    expect(r.tono).toBe("crit");
    expect(r.titulo).toContain("endeudarse");
    expect(todo(r)).toContain("intereses");
  });

  it("enlaza al cálculo de crédito con el monto leído", () => {
    expect(responder("¿Podemos gastar 800 mil en un viaje?", contexto(base)).ir?.ruta).toBe("/credito?compra=800000");
  });

  it("con una deuda viva compara contra abonarla", () => {
    const c = contexto({ ...base, deudas: [deuda({ saldo: 6_000_000, tasa_ea: 28, cuota: 400_000 })] });
    expect(todo(responder("¿Podemos gastar 800 mil en un viaje?", c))).toContain("La otra opción");
  });

  it("con costo de vida cero no divide por cero", () => {
    const r = responder("¿Podemos gastar 800 mil en un viaje?", contexto());
    expect(todo(r)).toContain("0 días");
  });
});

describe("responder: abonos", () => {
  const deudas = [deuda({ saldo: 10_000_000, tasa_ea: 25, cuota: 500_000 })];

  it("sin deudas con saldo avisa que no hay nada que abonar", () => {
    const r = responder("¿Qué pasa si abonamos 300 mil más al mes?", contexto({ deudas: [deuda({ saldo: 0 })] }));
    expect(r.titulo).toBe("No tienen deudas con saldo");
    expect(r.tono).toBe("ok");
  });

  it("un abono mensual adelanta la salida y la enlaza al plan con el abono", () => {
    const r = responder("¿Qué pasa si abonamos 300 mil más al mes?", contexto({ deudas }));
    expect(r.entendida).toBe(true);
    expect(r.titulo).toMatch(/Saldrían de deudas \d+ meses antes/);
    expect(todo(r)).toContain("$300000 más cada mes");
    expect(r.ir?.ruta).toBe("/deudas?abono=300000");
  });

  it("suma el abono actual del hogar al enlace", () => {
    const c = contexto({ deudas, hogar: hogar({ abono_extra: 100_000 }) });
    expect(responder("¿Qué pasa si abonamos 300 mil más al mes?", c).ir?.ruta).toBe("/deudas?abono=400000");
  });

  it("un abono único se reconoce por «de una vez» y no cambia la ruta a abono mensual", () => {
    const r = responder("¿Qué pasa si abonamos 2 millones de una vez?", contexto({ deudas }));
    expect(todo(r)).toContain("Un abono único de $2000000");
    expect(r.ir?.ruta).toBe("/deudas");
  });

  it("los meses ganados nunca son negativos", () => {
    const r = responder("¿Qué pasa si abonamos 300 mil más al mes?", contexto({ deudas }));
    expect(r.titulo).not.toMatch(/-\d/);
  });

  it("avisa cuando el abono supera lo que les queda libre", () => {
    const c = contexto({ deudas, gastos: [gasto({ monto: 4_000_000 })] });
    expect(todo(responder("¿Qué pasa si abonamos 3 millones más al mes?", c))).toContain("Ojo");
  });

  it("con una cuota que no cubre intereses dice que primero hay que renegociar", () => {
    const c = contexto({ deudas: [deuda({ saldo: 20_000_000, tasa_ea: 40, cuota: 100_000 })] });
    const r = responder("¿Qué pasa si abonamos 300 mil más al mes?", c);
    expect(r.tono).toBe("crit");
    expect(r.titulo).toContain("no baja");
  });

  it("sin monto no se interpreta como abono", () => {
    expect(responder("¿Qué pasa si abonamos más?", contexto({ deudas })).entendida).toBe(false);
  });
});

describe("responder: ahorrar para algo", () => {
  it("con plazo calcula el aporte mensual (monto / plazo)", () => {
    const r = responder("Queremos ahorrar 3 millones en 6 meses", contexto());
    expect(r.titulo).toBe("Necesitan apartar $500000 al mes");
    expect(r.lineas[0]).toContain("$3000000 en 6 meses");
    expect(r.tono).toBe("ok");
  });

  it("si el aporte excede lo libre, dice en cuánto llegarían y cuánto recortar", () => {
    const c = contexto({ gastos: [gasto({ monto: 4_700_000 })] });
    const r = responder("Queremos ahorrar 3 millones en 6 meses", c);
    expect(r.tono).toBe("warn");
    // Libre 300.000: llegarían en 10 meses, o recortan los 200.000 que faltan.
    expect(todo(r)).toContain("llegarían en 10 meses");
    expect(todo(r)).toContain("recortar $200000");
  });

  it("si no queda nada libre, manda a cuadrar el presupuesto", () => {
    const c = contexto({ gastos: [gasto({ monto: 5_000_000 })] });
    const r = responder("Queremos ahorrar 3 millones en 6 meses", c);
    expect(todo(r)).toContain("primero hay que cuadrar el presupuesto");
  });

  it("sin plazo estima cuándo llegarían apartando todo lo libre y pide el plazo", () => {
    const c = contexto({ gastos: [gasto({ monto: 4_000_000 })] });
    const r = responder("Queremos ahorrar 3 millones", c);
    expect(r.titulo).toBe("Llegarían en 3 meses");
    expect(todo(r)).toContain("plazo");
  });

  it("sin plazo y sin nada libre no promete un plazo", () => {
    const c = contexto({ gastos: [gasto({ monto: 5_000_000 })] });
    const r = responder("Queremos ahorrar 3 millones", c);
    expect(r.titulo).toContain("no les queda nada libre");
    expect(r.ir?.ruta).toBe("/presupuesto");
  });

  it("un plazo por mes del año se traduce a meses desde hoy", () => {
    const r = responder("Queremos ahorrar 3 millones para diciembre", contexto());
    expect(r.titulo).toBe("Necesitan apartar $1000000 al mes");
  });
});

describe("responder: deudas", () => {
  it("dice en cuántos meses salen y hacia qué mes y año", () => {
    const c = contexto({ deudas: [deuda({ saldo: 1_000_000, tasa_ea: 0, cuota: 500_000 })] });
    const r = responder("¿Cuándo salimos de deudas?", c);
    expect(r.titulo).toContain("En 2 meses");
    // Septiembre de 2026 + 2 meses.
    expect(r.titulo).toContain("noviembre de 2026");
  });

  it("el cambio de año se refleja en el año de salida", () => {
    const c = contexto({ deudas: [deuda({ saldo: 3_000_000, tasa_ea: 0, cuota: 500_000 })] });
    const r = responder("¿Cuándo salimos de deudas?", c);
    // 6 meses desde septiembre de 2026: marzo de 2027.
    expect(r.titulo).toContain("marzo de 2027");
  });

  it("cuenta cuántas deudas y cuánto deben en total, en singular o plural", () => {
    const una = responder("¿Cuándo salimos de deudas?", contexto({ deudas: [deuda({ saldo: 1_000_000, cuota: 500_000 })] }));
    expect(todo(una)).toContain("Deben $1000000 entre 1 deuda,");
    const dos = responder("¿Cuándo salimos de deudas?", contexto({ deudas: [deuda({ id: "1", saldo: 1_000_000, cuota: 500_000 }), deuda({ id: "2", saldo: 2_000_000, cuota: 500_000 })] }));
    expect(todo(dos)).toContain("entre 2 deudas");
    expect(todo(dos)).toContain("$3000000");
  });

  it("sin deudas lo dice", () => {
    expect(responder("¿Cuándo salimos de deudas?", contexto()).titulo).toBe("No tienen deudas con saldo");
  });

  it("una deuda cuya cuota no cubre intereses nunca se termina", () => {
    const c = contexto({ deudas: [deuda({ saldo: 20_000_000, tasa_ea: 40, cuota: 100_000 })] });
    const r = responder("¿Cuándo salimos de deudas?", c);
    expect(r.titulo).toContain("nunca");
    expect(r.tono).toBe("crit");
  });

  it("menciona el abono extra solo si existe", () => {
    const deudas = [deuda({ saldo: 3_000_000, tasa_ea: 10, cuota: 500_000 })];
    expect(todo(responder("¿Cuándo salimos de deudas?", contexto({ deudas })))).toContain("Sin abono extra");
    expect(todo(responder("¿Cuándo salimos de deudas?", contexto({ deudas, hogar: hogar({ abono_extra: 200_000 }) })))).toContain("abono extra de $200000");
  });
});

describe("responder: cuánto llevamos gastado", () => {
  const movs = [
    movimiento({ id: "1", fecha: "2026-09-03", categoria: "Ocio", monto: 100_000 }),
    movimiento({ id: "2", fecha: "2026-09-10", categoria: "Mercado", monto: 300_000 }),
    movimiento({ id: "3", fecha: "2026-08-28", categoria: "Ocio", monto: 999_000 }),
    movimiento({ id: "4", fecha: "2026-09-12", categoria: "Ocio", monto: 5_000_000, clase: "ingreso" }),
  ];

  it("suma solo los gastos del mes en curso", () => {
    const r = responder("¿Cuánto llevamos gastado?", contexto({ movimientos: movs }));
    expect(r.titulo).toContain("septiembre: $400000");
    expect(r.lineas[0]).toBe("2 movimientos.");
  });

  it("filtra por la categoría mencionada", () => {
    const r = responder("¿Cuánto llevamos gastado en ocio?", contexto({ movimientos: movs }));
    expect(r.titulo).toContain("$100000 en ocio");
    expect(r.lineas[0]).toBe("1 movimiento.");
  });

  it("«el mes pasado» mira el mes anterior, también en enero", () => {
    const pasado = responder("¿Cuánto gastamos el mes pasado?", contexto({ movimientos: movs }));
    expect(pasado.titulo).toContain("agosto: $999000");

    const enero = responder("¿Cuánto gastamos el mes pasado?", contexto({
      hoy: new Date(2027, 0, 15),
      movimientos: [movimiento({ fecha: "2026-12-20", monto: 70_000 })],
    }));
    expect(enero.titulo).toContain("diciembre: $70000");
  });

  it("compara contra el presupuesto cuando lo hay y avisa si se pasaron", () => {
    const c = contexto({ movimientos: movs, gastos: [gasto({ categoria: "Ocio", monto: 80_000 })] });
    const r = responder("¿Cuánto llevamos gastado en ocio?", c);
    expect(r.lineas[1]).toContain("$80000");
    expect(r.lineas[1]).toContain("125 %");
    expect(r.tono).toBe("warn");
  });

  it("sin presupuesto lo dice y no divide por cero", () => {
    const r = responder("¿Cuánto llevamos gastado?", contexto({ movimientos: movs }));
    expect(r.lineas[1]).toBe("No hay presupuesto para comparar.");
    expect(r.tono).toBe("neutro");
  });

  it("sin movimientos responde con cero", () => {
    const r = responder("¿Cuánto llevamos gastado?", contexto());
    expect(r.titulo).toContain("$0");
    expect(r.lineas[0]).toBe("0 movimientos.");
  });
});

describe("responder: colchón, patrimonio y salud", () => {
  it("el colchón informa meses cubiertos y lo que falta para 3 y 6 meses", () => {
    const c = contexto({ gastos: [gasto({ monto: 2_000_000 })], metas: [meta({ es_emergencia: true, acumulado: 1_000_000 })] });
    const r = responder("¿Cómo está el colchón?", c);
    expect(r.titulo).toBe("El colchón cubre 0,5 meses de vida");
    expect(r.tono).toBe("crit");
    expect(todo(r)).toContain("faltan $5000000");
    expect(todo(r)).toContain("para 6, $11000000");
  });

  it("lo que falta nunca es negativo si el colchón ya sobra", () => {
    const c = contexto({ gastos: [gasto({ monto: 1_000_000 })], metas: [meta({ es_emergencia: true, acumulado: 20_000_000 })] });
    const r = responder("¿Cómo está el colchón?", c);
    expect(r.tono).toBe("ok");
    expect(todo(r)).toContain("faltan $0");
  });

  it("el patrimonio informa activos, deudas y neto", () => {
    const c = contexto({
      activos: [activo({ valor: 10_000_000 })],
      deudas: [deuda({ saldo: 3_000_000, cuota: 100_000 })],
    });
    const r = responder("¿Cuánto es nuestro patrimonio?", c);
    expect(r.titulo).toContain("$7000000");
    expect(todo(r)).toContain("Tienen $10000000 y deben $3000000");
    expect(r.tono).toBe("ok");
  });

  it("un patrimonio negativo se marca como advertencia", () => {
    const c = contexto({ activos: [activo({ valor: 1_000_000 })], deudas: [deuda({ saldo: 3_000_000, cuota: 100_000 })] });
    expect(responder("¿Cuánto es nuestro patrimonio?", c).tono).toBe("warn");
  });

  it("«cómo vamos» muestra el puntaje y el nivel de la ruta", () => {
    const c = contexto({ gastos: [gasto({ monto: 2_000_000 })] });
    const r = responder("¿Cómo vamos?", c);
    expect(r.titulo).toBe(`Puntaje de salud: ${c.puntaje.total} de 100`);
    expect(todo(r)).toContain("«Primeros pasos»");
  });

  it("si no hay nivel dice que completaron la ruta", () => {
    expect(todo(responder("¿Cómo vamos?", contexto({ nivel: null })))).toContain("Completaron la ruta");
  });

  it("«cuánto nos queda» refleja lo libre; si es negativo, lo dice como exceso", () => {
    const ok = responder("¿Cuánto nos queda?", contexto({ gastos: [gasto({ monto: 2_000_000 })] }));
    expect(ok.titulo).toBe("Les quedan $3000000 sin asignar al mes");
    const mal = responder("¿Cuánto nos queda?", contexto({ gastos: [gasto({ monto: 6_000_000 })] }));
    expect(mal.tono).toBe("crit");
    expect(mal.titulo).toBe("Están $1000000 por encima de lo que entra");
  });
});

// Regresiones: leerPlazo y la categoría buscaban texto sin límite de palabra.
describe("preguntas: palabras completas", () => {
  it("«a mayor plazo» no se lee como «a mayo»", () => {
    expect(leerPlazo("ahorrar a mayor plazo", HOY)).toBeNull();
    expect(leerPlazo("ahorrar 3 millones a mayo", HOY)).not.toBeNull();
  });

  it("un mes seguido de puntuación sigue contando", () => {
    expect(leerPlazo("para diciembre.", HOY)).toBe(leerPlazo("para diciembre", HOY));
    expect(leerPlazo("para diciembre", HOY)).not.toBeNull();
  });

  it("«negocio» no se confunde con la categoría Ocio", () => {
    const movs = [
      movimiento({ id: "1", fecha: "2026-09-03", categoria: "Ocio", monto: 100_000 }),
      movimiento({ id: "2", fecha: "2026-09-10", categoria: "Mercado", monto: 300_000 }),
    ];
    const r = responder("¿Cuánto llevamos gastado en el negocio?", contexto({ movimientos: movs }));
    expect(r.titulo).not.toContain("en ocio");
    expect(r.titulo).toContain("$400000");
  });

  it("la categoría se reconoce aunque venga con puntuación", () => {
    const movs = [movimiento({ id: "1", fecha: "2026-09-03", categoria: "Ocio", monto: 100_000 })];
    const r = responder("¿Cuánto llevamos gastado en ocio, este mes?", contexto({ movimientos: movs }));
    expect(r.titulo).toContain("en ocio");
  });
});
