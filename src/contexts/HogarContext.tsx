import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { supabase } from "@/services/supabase";
import { actualizarHogar, obtenerOCrearHogar, integrantes as leerIntegrantes } from "@/services/hogar.service";
import * as coleccion from "@/services/coleccion.service";
import {
  aplicarCambioRemoto,
  fusionarPorId,
  insertarSiFalta,
  quitarPorId,
  type ConId,
} from "@/lib/listas";
import { useSesion } from "./SesionContext";
import type {
  Activo,
  CierreMensual,
  Concepto,
  Decision,
  Deuda,
  GastoPresupuesto,
  Hogar,
  Ingreso,
  MapaTablas,
  Meta,
  Movimiento,
  NombreTabla,
  PendienteMes,
  Perfil,
  ReglaCategoria,
} from "@/models/dominio";

type Filas = { [K in NombreTabla]: MapaTablas[K][] };

const TABLAS: NombreTabla[] = [
  "ingresos",
  "gastos_presupuesto",
  "deudas",
  "metas",
  "movimientos",
  "reglas_categoria",
  "cierres_mensuales",
  "activos",
  "decisiones",
  "pendientes_mes",
  "conceptos",
];

const ORDEN: Record<NombreTabla, { columna: string; ascendente?: boolean }> = {
  ingresos: { columna: "orden" },
  gastos_presupuesto: { columna: "orden" },
  deudas: { columna: "orden" },
  metas: { columna: "orden" },
  movimientos: { columna: "fecha", ascendente: false },
  reglas_categoria: { columna: "creada_en" },
  cierres_mensuales: { columna: "periodo" },
  activos: { columna: "orden" },
  decisiones: { columna: "orden" },
  pendientes_mes: { columna: "creado_en" },
  conceptos: { columna: "orden" },
};

const VACIO: Filas = {
  ingresos: [],
  gastos_presupuesto: [],
  deudas: [],
  metas: [],
  movimientos: [],
  reglas_categoria: [],
  cierres_mensuales: [],
  activos: [],
  decisiones: [],
  pendientes_mes: [],
  conceptos: [],
};

interface ValorHogar {
  hogar: Hogar | null;
  perfiles: Perfil[];
  /** Quien abrió la app. */
  idA: string | null;
  /** La pareja, cuando ya se unió. */
  idB: string | null;
  nombreDe: (usuarioId: string | null) => string;
  /** 'a' | 'b' | 'comun', para pintar la etiqueta del color correcto. */
  ladoDe: (usuarioId: string | null) => "a" | "b" | "comun";

  ingresos: Ingreso[];
  gastos: GastoPresupuesto[];
  deudas: Deuda[];
  metas: Meta[];
  movimientos: Movimiento[];
  reglas: ReglaCategoria[];
  cierres: CierreMensual[];
  activos: Activo[];
  decisiones: Decision[];
  /** Pagos extra del mes, pendientes de registrar. */
  pendientes_mes: PendienteMes[];
  /** Gastos de siempre, para anotarlos con un toque. */
  conceptos: Concepto[];

  cargando: boolean;
  error: string;
  /** Último fallo al guardar. Antes se perdía en silencio y la pantalla
   *  simplemente no reaccionaba, que es la peor forma de fallar. */
  errorEscritura: string;
  descartarErrorEscritura: () => void;
  enVivo: boolean;

  /* crear, editar y borrar no lanzan: el fallo va a `errorEscritura`, que el
   * Layout muestra en cualquier pantalla. Devuelven si la base aceptó el
   * cambio, para que quien cierra un formulario o marca algo como hecho lo
   * haga solo si de verdad se guardó. Antes devolvían void y la pantalla daba
   * por guardado lo que la base había rechazado. */
  crear: <T extends NombreTabla>(tabla: T, fila: Record<string, unknown>) => Promise<boolean>;
  editar: (tabla: NombreTabla, id: string, cambios: Record<string, unknown>) => Promise<boolean>;
  borrar: (tabla: NombreTabla, id: string) => Promise<boolean>;
  /** Esta sí lanza: quienes la usan (importar, registrar fijos) muestran el
   *  error en su propio formulario y necesitan el total insertado. */
  crearVarias: (tabla: NombreTabla, filas: Record<string, unknown>[]) => Promise<number>;
  cambiarHogar: (cambios: Partial<Hogar>) => Promise<void>;
  recargar: () => Promise<void>;
}

const HogarContext = createContext<ValorHogar | null>(null);

/** Arma un mensaje que de verdad diga qué pasó. Supabase devuelve objetos
 *  planos con `message`, `details`, `hint` y `code`; ninguno es un `Error`. */
function detalleDeError(e: unknown): string {
  if (typeof e === "object" && e !== null) {
    const o = e as { message?: string; details?: string; hint?: string; code?: string };
    const partes = [o.message, o.details, o.hint].filter(
      (p): p is string => typeof p === "string" && p.length > 0,
    );
    if (partes.length > 0) {
      return o.code ? `${partes.join(" · ")} [${o.code}]` : partes.join(" · ");
    }
  }
  if (e instanceof Error && e.message) return e.message;
  return "No se pudo abrir el hogar";
}

/*
 * El estado del hogar pertenece a un usuario. Con `key` por usuario, React lo
 * descarta entero cuando cambia quien entró (o cuando sale): antes el efecto
 * de arranque lo vaciaba a mano con varios setState, que es justo lo que el
 * compilador de React marca como renders en cascada.
 */
export function HogarProvider({ children }: { children: ReactNode }) {
  const { usuario } = useSesion();
  return <HogarDelUsuario key={usuario?.id ?? "sin-sesion"}>{children}</HogarDelUsuario>;
}

function HogarDelUsuario({ children }: { children: ReactNode }) {
  const { usuario, correo } = useSesion();
  const usuarioId = usuario?.id ?? null;
  const [hogar, setHogar] = useState<Hogar | null>(null);
  const [perfiles, setPerfiles] = useState<Perfil[]>([]);
  const [filas, setFilas] = useState<Filas>(VACIO);
  // Sin sesión no hay nada que cargar; con sesión, se arranca cargando.
  const [cargando, setCargando] = useState(usuarioId !== null);
  const [error, setError] = useState("");
  const [errorEscritura, setErrorEscritura] = useState("");
  const [enVivo, setEnVivo] = useState(false);

  const hogarRef = useRef<string | null>(null);
  // Copia siempre fresca de las filas, para poder revertir un cambio que la
  // base rechace sin depender del cierre de la función.
  const filasRef = useRef<Filas>(VACIO);
  useEffect(() => {
    filasRef.current = filas;
  }, [filas]);

  // Único punto que reescribe la lista de una tabla. Los cambios en sí son
  // funciones puras de lib/listas.ts, con pruebas; aquí solo se conecta con el
  // estado. Si la lista no cambió, se conserva el objeto y no se repinta.
  const cambiarLista = useCallback((tabla: NombreTabla, cambio: (lista: ConId[]) => ConId[]) => {
    setFilas((p) => {
      const antes = p[tabla] as ConId[];
      const despues = cambio(antes);
      return despues === antes ? p : { ...p, [tabla]: despues as never };
    });
  }, []);

  const cargarTodo = useCallback(async (hogarId: string) => {
    const fallidas: string[] = [];

    // Una tabla que falla no puede tumbar la aplicación entera. Pasa, sobre
    // todo, cuando el código va por delante de las migraciones: la tabla
    // todavía no existe en la base y antes eso dejaba la pantalla en blanco.
    const resultados = await Promise.all(
      TABLAS.map((t) =>
        coleccion.listar(t, hogarId, ORDEN[t]).catch((e: unknown) => {
          fallidas.push(t);
          console.warn(`No se pudo leer la tabla ${t}:`, e);
          return [] as never[];
        }),
      ),
    );

    const nuevas = { ...VACIO } as Filas;
    TABLAS.forEach((t, i) => {
      // El índice coincide porque Promise.all conserva el orden del arreglo.
      nuevas[t] = resultados[i] as never;
    });
    setFilas(nuevas);

    if (fallidas.length > 0) {
      setErrorEscritura(
        `No se pudieron leer estas tablas: ${fallidas.join(", ")}. ` +
          `Suele significar que falta ejecutar alguna migración en Supabase; ` +
          `el resto del tablero funciona con normalidad.`,
      );
    }
  }, []);

  // ---- arranque: resolver hogar y traer datos --------------------------
  // Depende del id y no del objeto `usuario`: Supabase entrega un objeto
  // nuevo en cada renovación del token, y antes eso recargaba todo el hogar.
  useEffect(() => {
    if (!usuarioId) return;

    let vivo = true;

    (async () => {
      try {
        const h = await obtenerOCrearHogar(usuarioId, correo);
        if (!vivo) return;
        setHogar(h);
        hogarRef.current = h.id;
        const [gente] = await Promise.all([leerIntegrantes(h.id), cargarTodo(h.id)]);
        if (!vivo) return;
        setPerfiles(gente);
      } catch (e) {
        // Los errores de Supabase no son instancias de Error: si se filtran
        // con `instanceof` se pierde justo el mensaje que explica la causa.
        if (vivo) setError(detalleDeError(e));
      } finally {
        if (vivo) setCargando(false);
      }
    })();

    return () => {
      vivo = false;
    };
  }, [usuarioId, correo, cargarTodo]);

  // ---- tiempo real: un solo canal para todo el hogar -------------------
  useEffect(() => {
    if (!hogar) return;

    const aplicar = (tabla: NombreTabla) => (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
      cambiarLista(tabla, (lista) =>
        aplicarCambioRemoto(lista, {
          tipo: payload.eventType,
          nueva: payload.new as { id?: string } | null,
          vieja: payload.old as { id?: string } | null,
        }),
      );
    };

    const canal = supabase.channel(`hogar:${hogar.id}`);

    for (const tabla of TABLAS) {
      canal.on(
        "postgres_changes",
        { event: "*", schema: "public", table: tabla, filter: `hogar_id=eq.${hogar.id}` },
        aplicar(tabla),
      );
    }

    canal.on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "hogares", filter: `id=eq.${hogar.id}` },
      (payload) => setHogar(payload.new as Hogar),
    );

    canal.on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "miembros", filter: `hogar_id=eq.${hogar.id}` },
      () => {
        void leerIntegrantes(hogar.id).then(setPerfiles);
      },
    );

    canal.subscribe((estado) => setEnVivo(estado === "SUBSCRIBED"));

    return () => {
      setEnVivo(false);
      void supabase.removeChannel(canal);
    };
  }, [hogar?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- acciones --------------------------------------------------------
  const conHogar = useCallback(<R,>(fn: (id: string) => Promise<R>): Promise<R> => {
    const id = hogarRef.current;
    if (!id) return Promise.reject(new Error("Todavía no hay un hogar abierto"));
    return fn(id);
  }, []);

  const crear = useCallback(
    async (tabla: NombreTabla, fila: Record<string, unknown>) => {
      try {
        await conHogar(async (hogarId) => {
          const creada = await coleccion.insertar(tabla, { ...fila, hogar_id: hogarId });
          // Pintado inmediato: no se espera al eco del WebSocket, que luego
          // llega con el mismo id y no la duplica.
          cambiarLista(tabla, (lista) => insertarSiFalta(lista, creada as ConId));
        });
        setErrorEscritura("");
        return true;
      } catch (e) {
        setErrorEscritura(detalleDeError(e));
        return false;
      }
    },
    [conHogar, cambiarLista],
  );

  const crearVarias = useCallback(
    async (tabla: NombreTabla, nuevas: Record<string, unknown>[]) => {
      return conHogar(async (hogarId) => {
        const total = await coleccion.insertarVarias(
          tabla,
          nuevas.map((f) => ({ ...f, hogar_id: hogarId })),
        );
        const frescas = await coleccion.listar(tabla, hogarId, ORDEN[tabla]);
        setFilas((p) => ({ ...p, [tabla]: frescas as never }));
        return total;
      });
    },
    [conHogar],
  );

  const editar = useCallback(
    async (tabla: NombreTabla, id: string, cambios: Record<string, unknown>) => {
      const antes = filasRef.current[tabla] as ConId[];
      cambiarLista(tabla, (lista) => fusionarPorId(lista, id, cambios));
      try {
        await coleccion.actualizar(tabla, id, cambios);
        setErrorEscritura("");
        return true;
      } catch (e) {
        // Se deshace el pintado optimista: la pantalla no puede mostrar algo
        // que la base rechazó.
        cambiarLista(tabla, () => antes);
        setErrorEscritura(detalleDeError(e));
        return false;
      }
    },
    [cambiarLista],
  );

  const borrar = useCallback(async (tabla: NombreTabla, id: string) => {
    const antes = filasRef.current[tabla] as ConId[];
    cambiarLista(tabla, (lista) => quitarPorId(lista, id));
    try {
      await coleccion.eliminar(tabla, id);
      setErrorEscritura("");
      return true;
    } catch (e) {
      cambiarLista(tabla, () => antes);
      setErrorEscritura(detalleDeError(e));
      return false;
    }
  }, [cambiarLista]);

  const cambiarHogar = useCallback(
    async (cambios: Partial<Hogar>) => {
      if (!hogar) return;
      setHogar({ ...hogar, ...cambios });
      // Por el servicio, como el resto de escrituras: el contexto no habla con
      // Supabase directo.
      await actualizarHogar(hogar.id, cambios);
    },
    [hogar],
  );

  const recargar = useCallback(async () => {
    await conHogar(cargarTodo);
  }, [conHogar, cargarTodo]);

  // ---- identidades -----------------------------------------------------
  const idA = usuario?.id ?? null;
  const idB = useMemo(() => perfiles.find((p) => p.id !== idA)?.id ?? null, [perfiles, idA]);

  const nombreDe = useCallback(
    (usuarioId: string | null) => {
      if (usuarioId === null) return "Compartido";
      const perfil = perfiles.find((p) => p.id === usuarioId);
      if (!perfil) return "Alguien";
      return perfil.nombre || perfil.correo.split("@")[0];
    },
    [perfiles],
  );

  const ladoDe = useCallback(
    (usuarioId: string | null): "a" | "b" | "comun" => {
      if (usuarioId === null) return "comun";
      if (usuarioId === idA) return "a";
      return "b";
    },
    [idA],
  );

  const valor = useMemo<ValorHogar>(
    () => ({
      hogar,
      perfiles,
      idA,
      idB,
      nombreDe,
      ladoDe,
      ingresos: filas.ingresos,
      gastos: filas.gastos_presupuesto,
      deudas: filas.deudas,
      metas: filas.metas,
      movimientos: filas.movimientos,
      reglas: filas.reglas_categoria,
      cierres: filas.cierres_mensuales,
      activos: filas.activos,
      decisiones: filas.decisiones,
      pendientes_mes: filas.pendientes_mes,
      conceptos: filas.conceptos,
      cargando,
      error,
      errorEscritura,
      descartarErrorEscritura: () => setErrorEscritura(""),
      enVivo,
      crear,
      editar,
      borrar,
      crearVarias,
      cambiarHogar,
      recargar,
    }),
    [
      hogar, perfiles, idA, idB, nombreDe, ladoDe, filas, cargando, error,
      errorEscritura, enVivo,
      crear, editar, borrar, crearVarias, cambiarHogar, recargar,
    ],
  );

  return <HogarContext.Provider value={valor}>{children}</HogarContext.Provider>;
}

export function useHogar(): ValorHogar {
  const valor = useContext(HogarContext);
  if (!valor) throw new Error("useHogar debe usarse dentro de <HogarProvider>");
  return valor;
}
