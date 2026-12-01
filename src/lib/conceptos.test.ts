import { describe, expect, it } from "vitest";
import { ordenarPorUso, sugerirConceptos, yaEsFrecuente } from "@/lib/conceptos";
import { concepto, movimiento } from "@/pruebas/fabricas";

const HOY = "2026-12-01";
let n = 0;
const gasto = (concepto: string, fecha: string, monto: number, extra: Partial<Parameters<typeof movimiento>[0]> = {}) =>
  movimiento({ id: `m${n++}`, clase: "gasto", concepto, fecha, monto, ...extra });

describe("sugerirConceptos", () => {
  const historial = [
    gasto("Gasolina Moto", "2026-11-07", 35_000, { categoria: "Transporte", pagado_por: "a" }),
    gasto("Gasolina moto", "2026-11-24", 34_325, { categoria: "Transporte", pagado_por: "a" }),
    gasto("Gasolina Moto", "2026-11-29", 27_000, { categoria: "Transporte", pagado_por: "a" }),
    gasto("Paquete Datos", "2026-11-23", 10_000, { categoria: "Servicios", pagado_por: "b" }),
    gasto("Paquete Datos", "2026-11-29", 10_000, { categoria: "Servicios", pagado_por: "b" }),
    gasto("Paquete datos", "2026-10-29", 10_000, { categoria: "Servicios", pagado_por: "b" }),
    gasto("Manubrio Moto", "2026-11-12", 48_000, { categoria: "Otros" }),
  ];

  it("propone lo que se anota tres o más veces, con su forma de escribirlo más común", () => {
    const s = sugerirConceptos(historial, [], HOY);
    expect(s.map((x) => x.nombre)).toEqual(["Gasolina Moto", "Paquete Datos"]);
    expect(s[0]).toMatchObject({ categoria: "Transporte", pagado_por: "a", veces: 3 });
  });

  it("solo propone un monto cuando es estable", () => {
    const s = sugerirConceptos(historial, [], HOY);
    expect(s.find((x) => x.nombre === "Gasolina Moto")?.monto).toBeNull();
    expect(s.find((x) => x.nombre === "Paquete Datos")?.monto).toBe(10_000);
  });

  it("no repite los que ya son frecuentes, sin importar mayúsculas", () => {
    const s = sugerirConceptos(historial, [concepto({ nombre: "gasolina moto" })], HOY);
    expect(s.map((x) => x.nombre)).toEqual(["Paquete Datos"]);
  });

  it("ignora lo viejo, lo registrado desde un fijo y los ingresos", () => {
    const s = sugerirConceptos(
      [
        gasto("Arepas", "2026-05-01", 36_000),
        gasto("Arepas", "2026-05-02", 36_000),
        gasto("Arepas", "2026-05-03", 36_000),
        gasto("Arriendo", "2026-09-08", 450_000, { gasto_id: "g1" }),
        gasto("Arriendo", "2026-10-08", 450_000, { gasto_id: "g1" }),
        gasto("Arriendo", "2026-11-08", 450_000, { gasto_id: "g1" }),
        movimiento({ id: "i1", clase: "ingreso", concepto: "Salario", fecha: "2026-11-15" }),
        movimiento({ id: "i2", clase: "ingreso", concepto: "Salario", fecha: "2026-11-30" }),
        movimiento({ id: "i3", clase: "ingreso", concepto: "Salario", fecha: "2026-10-31" }),
      ],
      [],
      HOY,
    );
    expect(s).toEqual([]);
  });
});

describe("ordenarPorUso", () => {
  it("el más usado en los últimos 90 días va primero; sin uso, el orden guardado", () => {
    const lista = [
      concepto({ id: "c1", nombre: "Pasajes", orden: 0 }),
      concepto({ id: "c2", nombre: "Arepas", orden: 1 }),
      concepto({ id: "c3", nombre: "Helado", orden: 2 }),
    ];
    const movs = [gasto("arepas", "2026-11-20", 36_000), gasto("Arepas", "2026-11-21", 36_000), gasto("Helado", "2026-11-22", 9_000)];
    expect(ordenarPorUso(lista, movs, HOY).map((c) => c.id)).toEqual(["c2", "c3", "c1"]);
  });
});

describe("yaEsFrecuente", () => {
  it("compara sin mayúsculas ni tildes, y un nombre vacío nunca lo es", () => {
    const lista = [concepto({ nombre: "Café" })];
    expect(yaEsFrecuente("cafe", lista)).toBe(true);
    expect(yaEsFrecuente("  ", lista)).toBe(false);
  });
});
