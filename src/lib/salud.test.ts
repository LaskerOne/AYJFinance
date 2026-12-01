import { describe, expect, it } from "vitest";
import type { Finanzas } from "@/lib/calculos";
import type { ResumenPatrimonio } from "@/lib/patrimonio";
import { nivelActual, puntajeSalud, rutaDeMadurez, TASA_CARA, textoPuntaje, type EntradaRuta } from "@/lib/salud";
import { activo, deuda, meta } from "@/pruebas/fabricas";

/** Solo los campos de Finanzas que salud.ts lee; el resto no importa aquí. */
function fin(p: Partial<Finanzas> = {}): Finanzas {
  return {
    ingreso: 0,
    gastos: 0,
    cuotas: 0,
    libre: 0,
    disponible: 0,
    tasaAhorro: 0,
    mesesColchon: 0,
    costoVida: 0,
    ...p,
  } as unknown as Finanzas;
}

function patrimonio(p: Partial<ResumenPatrimonio> = {}): ResumenPatrimonio {
  return {
    activos: 0,
    deudas: 0,
    neto: 0,
    porGrupo: { liquido: 0, invertido: 0, retiro: 0, bienes: 0 },
    ...p,
  };
}

const $ = (n: number) => `$${Math.round(n)}`;

function ruta(p: Partial<EntradaRuta> = {}) {
  return rutaDeMadurez({ f: fin(), p: patrimonio(), deudas: [], activos: [], metas: [], $, ...p });
}

/** Hogar perfecto: 100 puntos. Ingreso 1 000, gastos 100, sin cuotas. */
const PERFECTO = {
  f: fin({ ingreso: 1_000, gastos: 100, cuotas: 0, libre: 0, disponible: 300, tasaAhorro: 0.3, mesesColchon: 8 }),
  p: patrimonio({ neto: 5_000 }),
};

describe("puntajeSalud", () => {
  it("un hogar perfecto suma 100 y cada parte vale 20", () => {
    const r = puntajeSalud(PERFECTO.f, PERFECTO.p);
    expect(r.total).toBe(100);
    expect(r.partes).toHaveLength(5);
    for (const x of r.partes) expect(x.puntos).toBe(20);
  });

  it("el peor caso posible suma 0", () => {
    const peor = fin({ ingreso: 1_000, gastos: 900, cuotas: 700, libre: -300, tasaAhorro: -0.4, mesesColchon: 0 });
    const r = puntajeSalud(peor, patrimonio({ neto: -50_000 }));
    expect(r.total).toBe(0);
    for (const x of r.partes) expect(x.puntos).toBe(0);
  });

  it("ejemplo a mano: cada medida a mitad de camino da 50", () => {
    // Endeudamiento: cuotas/ingreso = 0,45, mitad entre 0,30 y 0,60 → 10.
    // Ahorro: 0,10 de 0,20 → 10. Colchón: 3 de 6 meses → 10.
    // Cuadre: libre/ingreso = −0,05, mitad entre −0,10 y 0 → 10.
    // Patrimonio: neto 600 sobre gasto anual 1 200 = 0,5 años → 10.
    const f = fin({ ingreso: 1_000, cuotas: 450, tasaAhorro: 0.1, mesesColchon: 3, libre: -50, gastos: 100 });
    const r = puntajeSalud(f, patrimonio({ neto: 600 }));
    for (const x of r.partes) expect(x.puntos).toBeCloseTo(10, 10);
    expect(r.total).toBe(50);
  });

  it("invariante: el total siempre está entre 0 y 100, aun con entradas extremas", () => {
    const valores = [-1e9, -1, -0.01, 0, 0.01, 0.5, 1, 7, 1e9];
    for (const ingreso of [0, 1_000, 1e7]) {
      for (const x of valores) {
        const f = fin({ ingreso, gastos: Math.abs(x) * 100, cuotas: x * 1_000, libre: x * 1_000, tasaAhorro: x, mesesColchon: x });
        const r = puntajeSalud(f, patrimonio({ neto: x * 1e6 }));
        expect(r.total).toBeGreaterThanOrEqual(0);
        expect(r.total).toBeLessThanOrEqual(100);
        expect(Number.isFinite(r.total)).toBe(true);
        for (const parte of r.partes) {
          expect(parte.puntos).toBeGreaterThanOrEqual(0);
          expect(parte.puntos).toBeLessThanOrEqual(20);
        }
      }
    }
  });

  it("invariante: el total es la suma de las partes redondeada", () => {
    const f = fin({ ingreso: 3_000_000, gastos: 1_700_000, cuotas: 800_000, libre: -20_000, tasaAhorro: 0.07, mesesColchon: 1.3 });
    const r = puntajeSalud(f, patrimonio({ neto: 9_000_000 }));
    expect(r.total).toBe(Math.round(r.partes.reduce((s, x) => s + x.puntos, 0)));
  });

  it("monotonía: mejorar una medida nunca baja el puntaje", () => {
    const base = fin({ ingreso: 1_000, gastos: 400, cuotas: 500, libre: -80, tasaAhorro: 0.02, mesesColchon: 0.5 });
    const p0 = patrimonio({ neto: 100 });
    const total0 = puntajeSalud(base, p0).total;
    // Menos cuotas, más ahorro, más colchón, mejor cuadre y más patrimonio.
    expect(puntajeSalud({ ...base, cuotas: 350 }, p0).total).toBeGreaterThanOrEqual(total0);
    expect(puntajeSalud({ ...base, tasaAhorro: 0.12 }, p0).total).toBeGreaterThanOrEqual(total0);
    expect(puntajeSalud({ ...base, mesesColchon: 4 }, p0).total).toBeGreaterThanOrEqual(total0);
    expect(puntajeSalud({ ...base, libre: -10 }, p0).total).toBeGreaterThanOrEqual(total0);
    expect(puntajeSalud(base, patrimonio({ neto: 3_000 })).total).toBeGreaterThanOrEqual(total0);
  });

  it("sin ingreso no hay endeudamiento ni descuadre que medir: esas dos partes dan lo máximo", () => {
    const r = puntajeSalud(fin({ ingreso: 0, cuotas: 500, libre: -500 }), patrimonio());
    const [endeudamiento, , , cuadre] = r.partes;
    expect(endeudamiento.puntos).toBe(20);
    expect(cuadre.puntos).toBe(20);
  });

  it("sin gastos no hay «años de patrimonio»: la parte de patrimonio da 0", () => {
    const r = puntajeSalud(fin({ gastos: 0 }), patrimonio({ neto: 1e9 }));
    expect(r.partes[4].puntos).toBe(0);
  });

  it("los umbrales de endeudamiento: 30 % da todo y 60 % da nada", () => {
    const conDti = (d: number) => puntajeSalud(fin({ ingreso: 1_000, cuotas: d * 1_000 }), patrimonio()).partes[0].puntos;
    expect(conDti(0)).toBe(20);
    expect(conDti(0.3)).toBe(20);
    expect(conDti(0.6)).toBe(0);
    expect(conDti(0.9)).toBe(0);
  });
});

describe("textoPuntaje", () => {
  it("las fronteras: 70 es sólida, 40 en construcción, por debajo frágil", () => {
    expect(textoPuntaje(100)).toEqual({ tono: "ok", texto: "Sólida" });
    expect(textoPuntaje(70).tono).toBe("ok");
    expect(textoPuntaje(69).tono).toBe("warn");
    expect(textoPuntaje(40).texto).toBe("En construcción");
    expect(textoPuntaje(39)).toEqual({ tono: "crit", texto: "Frágil" });
    expect(textoPuntaje(0).tono).toBe("crit");
  });

  it("invariante: todo puntaje 0–100 tiene un tono, y el tono no mejora al bajar el puntaje", () => {
    const orden = { crit: 0, warn: 1, ok: 2 } as const;
    let previo = 2;
    for (let t = 100; t >= 0; t--) {
      const o = orden[textoPuntaje(t).tono];
      expect(o).toBeLessThanOrEqual(previo);
      previo = o;
    }
  });
});

describe("rutaDeMadurez", () => {
  it("siempre devuelve seis niveles numerados del 1 al 6, con progreso entre 0 y 1", () => {
    const casos: EntradaRuta[] = [
      { f: fin(), p: patrimonio(), deudas: [], activos: [], metas: [], $ },
      {
        f: fin({ ingreso: 1_000, libre: -900, mesesColchon: 99, tasaAhorro: 5, gastos: 10 }),
        p: patrimonio({ deudas: 100, porGrupo: { liquido: 0, invertido: 1e9, retiro: 1e9, bienes: 0 } }),
        deudas: [deuda({ saldo: 100, tasa_ea: 50 })],
        activos: [activo({ tipo: "afc", aporte_mensual: 1 })],
        metas: [meta({ aporte: 10 })],
        $,
      },
    ];
    for (const c of casos) {
      const niveles = rutaDeMadurez(c);
      expect(niveles.map((n) => n.n)).toEqual([1, 2, 3, 4, 5, 6]);
      for (const n of niveles) {
        expect(n.progreso).toBeGreaterThanOrEqual(0);
        expect(n.progreso).toBeLessThanOrEqual(1);
        expect(Number.isFinite(n.progreso)).toBe(true);
        if (n.logrado) expect(n.progreso).toBeGreaterThan(0);
      }
    }
  });

  it("nivel 1: logrado solo si disponible y libre no son negativos", () => {
    expect(ruta({ f: fin({ disponible: 0, libre: 0 }) })[0].logrado).toBe(true);
    expect(ruta({ f: fin({ disponible: -1, libre: 10 }) })[0].logrado).toBe(false);
    expect(ruta({ f: fin({ disponible: 10, libre: -1 }) })[0].logrado).toBe(false);
  });

  it("nivel 1: el progreso baja linealmente hasta 0 con un descuadre del 10 % del ingreso", () => {
    const n = (libre: number) => ruta({ f: fin({ ingreso: 1_000, libre, disponible: 100 }) })[0];
    expect(n(50).progreso).toBe(1);
    expect(n(-50).progreso).toBeCloseTo(0.5, 10);
    expect(n(-100).progreso).toBeCloseTo(0, 10);
    expect(n(-500).progreso).toBe(0);
    expect(ruta({ f: fin({ ingreso: 0, libre: -5 }) })[0].progreso).toBe(0);
  });

  it("niveles de colchón: 1 mes y 3 meses, con progreso proporcional", () => {
    const f = (m: number) => ruta({ f: fin({ mesesColchon: m }) });
    expect(f(0.5)[1].logrado).toBe(false);
    expect(f(0.5)[1].progreso).toBe(0.5);
    expect(f(1)[1].logrado).toBe(true);
    expect(f(2.9)[3].logrado).toBe(false);
    expect(f(2.9)[3].progreso).toBeCloseTo(2.9 / 3, 10);
    expect(f(3)[3].logrado).toBe(true);
  });

  it("deuda cara: el umbral es inclusivo y las deudas saldadas no cuentan", () => {
    const conTasa = (t: number, saldo = 1_000) => ruta({ deudas: [deuda({ saldo, tasa_ea: t })] })[2];
    expect(conTasa(TASA_CARA - 0.01).logrado).toBe(true);
    expect(conTasa(TASA_CARA).logrado).toBe(false);
    expect(conTasa(40, 0).logrado).toBe(true);
  });

  it("deuda cara: el progreso es la parte de la deuda total que ya no es cara", () => {
    const r = ruta({
      deudas: [deuda({ id: "cara", saldo: 1_000, tasa_ea: 30 }), deuda({ id: "barata", saldo: 3_000, tasa_ea: 8 })],
      p: patrimonio({ deudas: 4_000 }),
    })[2];
    expect(r.progreso).toBeCloseTo(0.75, 10);
    expect(r.estado).toContain("1 deuda cara suma");
  });

  it("deuda cara con el patrimonio sin deudas registradas: progreso 0, sin dividir entre cero", () => {
    const r = ruta({ deudas: [deuda({ saldo: 1_000, tasa_ea: 30 })], p: patrimonio({ deudas: 0 }) })[2];
    expect(r.progreso).toBe(0);
  });

  it("invertir: exige 15 % de ahorro y una meta con aporte (la de emergencia no cuenta) o algo invertido", () => {
    const f = fin({ tasaAhorro: 0.2 });
    expect(ruta({ f })[4].logrado).toBe(false);
    expect(ruta({ f, metas: [meta({ aporte: 100, es_emergencia: true })] })[4].logrado).toBe(false);
    expect(ruta({ f, metas: [meta({ aporte: 100 })] })[4].logrado).toBe(true);
    expect(ruta({ f, p: patrimonio({ porGrupo: { liquido: 0, invertido: 1, retiro: 0, bienes: 0 } }) })[4].logrado).toBe(true);
    expect(ruta({ f: fin({ tasaAhorro: 0.14 }), metas: [meta({ aporte: 100 })] })[4].logrado).toBe(false);
  });

  it("retiro: necesita aporte al retiro e invertido de al menos un año de gastos", () => {
    const retiro = activo({ tipo: "pension_voluntaria", aporte_mensual: 200_000 });
    const f = fin({ gastos: 1_000 });
    const lleno = patrimonio({ porGrupo: { liquido: 0, invertido: 8_000, retiro: 4_000, bienes: 0 } });
    expect(ruta({ f, activos: [retiro], p: lleno })[5].logrado).toBe(true);
    expect(ruta({ f, activos: [retiro], p: lleno })[5].progreso).toBe(1);
    // Sin aporte mensual a un activo de retiro no se logra aunque haya plata invertida.
    expect(ruta({ f, activos: [activo({ tipo: "cdt", aporte_mensual: 500 })], p: lleno })[5].logrado).toBe(false);
    // Con aporte pero poco invertido: 30 % por aportar + 70 % × (6 000 / 12 000).
    const medio = patrimonio({ porGrupo: { liquido: 0, invertido: 3_000, retiro: 3_000, bienes: 0 } });
    expect(ruta({ f, activos: [retiro], p: medio })[5].progreso).toBeCloseTo(0.65, 10);
  });

  it("retiro sin gastos registrados: no divide entre cero", () => {
    const r = ruta({ f: fin({ gastos: 0 }), activos: [activo({ tipo: "afc", aporte_mensual: 1 })] })[5];
    expect(r.progreso).toBeCloseTo(0.3, 10);
    expect(r.estado).toContain("0 años");
  });

  it("los textos pasan por el formateador recibido y usan coma decimal", () => {
    const r = ruta({ f: fin({ mesesColchon: 1.5, costoVida: 2_000, libre: 40 }) });
    expect(r[0].estado).toContain("$40");
    expect(r[1].estado).toContain("1,5 meses");
    expect(r[1].estado).toContain("$2000");
  });
});

describe("nivelActual", () => {
  const con = (...logrados: boolean[]) => logrados.map((logrado, i) => ({ n: i + 1, logrado }) as never);

  it("es el primer nivel sin lograr, aunque haya otros logrados después", () => {
    expect(nivelActual(con(true, true, false, true, false, false))).toBe(3);
    expect(nivelActual(con(false, true, true))).toBe(1);
  });

  it("con todos logrados pasa del último", () => {
    expect(nivelActual(con(true, true, true, true, true, true))).toBe(7);
  });

  it("sin niveles devuelve 1", () => {
    expect(nivelActual([])).toBe(1);
  });

  it("un hogar vacío empieza en el nivel 1 solo si descuadra; si no, en el 2", () => {
    // Con todo en cero el presupuesto «cuadra»: libre y disponible no son negativos.
    expect(nivelActual(ruta())).toBe(2);
    expect(nivelActual(ruta({ f: fin({ libre: -10, ingreso: 100 }) }))).toBe(1);
  });
});
