/**
 * El datáfono de cada sede y cómo se le cobra. Lo elige un administrador en
 * «Quiosco → Pago». Las llaves de Bold no están aquí: ésas viven en el servidor.
 */
export type Terminal = { model: string; serial: string; name: string };

/** Lo que Bold llama «impuesto por etiqueta»; vacío es sin impuesto. */
export const IMPUESTOS = [
  { id: "", label: "Sin impuesto" },
  { id: "IAC_8", label: "Impoconsumo 8 %" },
  { id: "IVA_5", label: "IVA 5 %" },
  { id: "IVA_19", label: "IVA 19 %" },
] as const;
export type Impuesto = (typeof IMPUESTOS)[number]["id"];

export type DatafonoConfig = {
  /** Un datáfono por sede: el cobro tiene que salir al lado de la tablet. */
  stores: Record<string, Terminal>;
  tax: Impuesto;
  /** Bold pide el correo de quien vende. */
  email: string;
};

export const NO_DATAFONO: DatafonoConfig = { stores: {}, tax: "", email: "" };

const text = (v: unknown, max = 80) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Deja sólo los campos conocidos, con su forma. */
export function cleanDatafono(raw: unknown): DatafonoConfig {
  const from = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const stores = from.stores && typeof from.stores === "object" ? from.stores : {};
  return {
    stores: Object.fromEntries(
      Object.entries(stores as Record<string, Partial<Terminal> | null>)
        .slice(0, 50)
        .map(([id, t]) => [id, { model: text(t?.model), serial: text(t?.serial), name: text(t?.name) }] as const)
        .filter(([, t]) => t.model && t.serial),
    ),
    tax: IMPUESTOS.find((i) => i.id === from.tax)?.id ?? "",
    email: text(from.email, 120),
  };
}

export const hasDatafono = (c: DatafonoConfig) => Object.keys(c.stores).length > 0;

/** Lo que falta para poder guardar, o null. */
export function datafonoProblem(c: DatafonoConfig): string | null {
  if (hasDatafono(c) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) return "Escribe el correo de tu cuenta de Bold.";
  return null;
}
