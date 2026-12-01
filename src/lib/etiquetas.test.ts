import { describe, expect, it } from "vitest";
import { etiquetaDe, NOMBRES_ETIQUETAS } from "@/lib/etiquetas";

describe("etiquetaDe: reconocimiento", () => {
  it("reconoce cada etiqueta con un concepto típico", () => {
    expect(etiquetaDe("Almuerzo corrientazo")).toBe("Comidas por fuera");
    expect(etiquetaDe("Café con leche")).toBe("Café y antojos");
    expect(etiquetaDe("Cerveza con amigos")).toBe("Licor y salidas");
    expect(etiquetaDe("Taxi al aeropuerto")).toBe("Transporte suelto");
    expect(etiquetaDe("Tienda de la esquina")).toBe("Tienda y mercaditos");
    expect(etiquetaDe("Steam juego nuevo")).toBe("Juegos y apps");
  });

  it("agrupa conceptos distintos de la misma costumbre bajo una sola etiqueta", () => {
    const comidas = ["Almuerzo", "Hamburguesa doble", "Domicilio Rappi", "Pizza familiar"];
    expect(new Set(comidas.map(etiquetaDe))).toEqual(new Set(["Comidas por fuera"]));
  });

  it("ignora mayúsculas, tildes y puntuación", () => {
    expect(etiquetaDe("CAFÉ")).toBe("Café y antojos");
    expect(etiquetaDe("cafe")).toBe(etiquetaDe("Café"));
    expect(etiquetaDe("Pastelería")).toBe("Café y antojos");
    expect(etiquetaDe("Pizza!!!")).toBe("Comidas por fuera");
    expect(etiquetaDe("Domicilio-Rappi")).toBe("Comidas por fuera");
  });

  it("devuelve siempre un nombre del catálogo o null", () => {
    const conceptos = ["Almuerzo", "Uber", "Arriendo", "Pantalones", "Cine", "", "   ", "123", "Netflix"];
    for (const c of conceptos) {
      const e = etiquetaDe(c);
      expect(e === null || NOMBRES_ETIQUETAS.includes(e)).toBe(true);
    }
  });
});

describe("etiquetaDe: bordes", () => {
  it("un concepto vacío o de solo espacios no tiene etiqueta", () => {
    expect(etiquetaDe("")).toBeNull();
    expect(etiquetaDe("   ")).toBeNull();
  });

  it("un concepto sin relación con ninguna costumbre devuelve null", () => {
    expect(etiquetaDe("Arriendo apartamento")).toBeNull();
    expect(etiquetaDe("Factura de la luz")).toBeNull();
  });

  it("es determinista: la misma entrada da la misma etiqueta", () => {
    expect(etiquetaDe("Almuerzo ejecutivo")).toBe(etiquetaDe("Almuerzo ejecutivo"));
  });
});

describe("etiquetaDe: raíces cortas piden palabra exacta", () => {
  it("«pan» exacto es antojo, pero «pantalones» no se confunde", () => {
    expect(etiquetaDe("Pan")).toBe("Café y antojos");
    expect(etiquetaDe("Pantalones")).toBeNull();
  });

  it("«doña» no se confunde con «dona»: «Tienda doña Marta» es tienda, no antojo", () => {
    expect(etiquetaDe("Tienda doña Marta")).toBe("Tienda y mercaditos");
    expect(etiquetaDe("Doña Marta")).toBeNull();
    expect(etiquetaDe("Dona")).toBeNull();
    expect(etiquetaDe("Donas")).toBe("Café y antojos");
  });

  it("«ron» exacto es licor, pero «rondas» no", () => {
    expect(etiquetaDe("Ron")).toBe("Licor y salidas");
    expect(etiquetaDe("Rondas")).toBeNull();
  });

  it("«bar» exacto es salida, pero «barbería» y «barra» no", () => {
    expect(etiquetaDe("Bar")).toBe("Licor y salidas");
    expect(etiquetaDe("Barbería")).toBeNull();
    expect(etiquetaDe("Barra")).toBeNull();
  });

  it("«bus» exacto es transporte, pero «búsqueda» y «bush» no", () => {
    expect(etiquetaDe("Bus")).toBe("Transporte suelto");
    expect(etiquetaDe("Busqueda")).toBeNull();
    expect(etiquetaDe("Bush")).toBeNull();
  });

  it("«app» exacto es juegos y apps, pero «aplicación» no", () => {
    expect(etiquetaDe("App")).toBe("Juegos y apps");
    expect(etiquetaDe("Aplicación")).toBeNull();
  });
});

describe("etiquetaDe: raíces largas aceptan prefijo", () => {
  it("plurales y derivados heredan la etiqueta", () => {
    expect(etiquetaDe("Arepas")).toBe("Comidas por fuera");
    expect(etiquetaDe("Pasajes")).toBe("Transporte suelto");
    expect(etiquetaDe("Recargas")).toBe("Juegos y apps");
  });
});

describe("etiquetaDe: precedencia", () => {
  it("la primera etiqueta que encaje gana: comida antes que antojo", () => {
    // «cena» (comidas) y «café» (antojos) en el mismo concepto.
    expect(etiquetaDe("Cena y café")).toBe("Comidas por fuera");
    expect(etiquetaDe("Café y cena")).toBe("Comidas por fuera");
  });
});

describe("NOMBRES_ETIQUETAS", () => {
  it("lista las seis etiquetas sin repetir", () => {
    expect(NOMBRES_ETIQUETAS).toHaveLength(6);
    expect(new Set(NOMBRES_ETIQUETAS).size).toBe(NOMBRES_ETIQUETAS.length);
  });
});

// Regresión: las raíces largas aceptan prefijos, y estas palabras empezaban
// como una costumbre sin serlo.
describe("etiquetaDe: palabras que empiezan como una raíz pero no lo son", () => {
  it.each([
    ["Tacones negros", "taco"],
    ["Gafas polarizadas", "pola"],
    ["Tintorería La Mejor", "tinto"],
  ])("«%s» no cae en una etiqueta por «%s»", (concepto) => {
    expect(etiquetaDe(concepto)).toBeNull();
  });

  it("las raíces siguen funcionando con sus palabras de verdad", () => {
    expect(etiquetaDe("Tacos al pastor")).toBe("Comidas por fuera");
    expect(etiquetaDe("Polas con amigos")).toBe("Licor y salidas");
    expect(etiquetaDe("Tinto en la oficina")).toBe("Café y antojos");
  });
});
