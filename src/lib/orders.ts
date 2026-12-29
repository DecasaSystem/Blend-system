import type { CartLine, DeliveryMode } from "./cart";
import { priceOf, sizesFor, type PriceCtx } from "./cart";
import type { Product, Store } from "./content";

/**
 * Pedidos: tipos y ayudas que comparten el servidor y el navegador.
 * Leer y escribir vive en `src/actions/orders.ts`, contra Postgres.
 */

/**
 * Los roles del equipo. `barra` atiende pedidos y edita la tienda; `admin`
 * además gestiona cuentas; `repartidor` sólo ve los domicilios que lleva.
 */
export const ROLES = ["admin", "barra", "repartidor"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrador",
  barra: "Barra",
  repartidor: "Repartidor",
};

/** Las cuatro columnas del tablero. */
export const STATUSES = ["nuevo", "preparando", "listo", "entregado"] as const;

/**
 * `pago` es un estado previo: el pedido existe pero aún no está pagado en
 * línea, así que no aparece en el tablero. La barra no debe ponerse a
 * preparar algo que todavía no se ha cobrado.
 *
 * `fallido` es su salida sin plata: el banco lo rechazó, se anuló, o el
 * enlace de pago venció sin usarse. Tampoco sale al tablero. Si después de
 * todo Bold avisa que se aprobó (un PSE que el banco tardó en confirmar),
 * el pedido vuelve a la vida y pasa a `nuevo`: la plata entró.
 */
export const PENDING_STATUSES = ["pago", "fallido"] as const;
export const ALL_STATUSES = [...PENDING_STATUSES, ...STATUSES] as const;

export type OrderStatus = (typeof ALL_STATUSES)[number];
export type BoardStatus = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pago: "Esperando pago",
  fallido: "Sin pagar",
  nuevo: "Nuevo",
  preparando: "Preparando",
  listo: "Listo",
  entregado: "Entregado",
};

/** Lo que se hace con un pedido en cada estado. */
export const STATUS_ACTION: Record<OrderStatus, string | null> = {
  pago: null,
  fallido: null,
  nuevo: "Empezar",
  preparando: "Marcar listo",
  listo: "Marcar entregado",
  entregado: null,
};

export const STATUS_COLOR: Record<OrderStatus, string> = {
  pago: "#8A7BA0",
  fallido: "#B0A8B9",
  nuevo: "#FF6A1A",
  preparando: "#7B3FF2",
  listo: "#8FD14F",
  entregado: "#8A7BA0",
};

/** Minutos a partir de los cuales el pedido se marca en rojo. */
export const LATE_AFTER: Record<OrderStatus, number> = {
  pago: Infinity,
  fallido: Infinity,
  nuevo: 3,
  preparando: 8,
  listo: 12,
  entregado: Infinity,
};

export type Customer = {
  name: string;
  phone: string;
  address?: string;
  notes?: string;
};

export type Order = {
  id: string;
  createdAt: number;
  /** Momento en que entró al estado actual. */
  statusAt: number;
  status: OrderStatus;
  mode: DeliveryMode;
  storeId: string;
  customer: Customer;
  lines: CartLine[];
  subtotal: number;
  delivery: number;
  total: number;
  payment: "tarjeta" | "efectivo" | "pendiente";
  paymentMethod?: "tarjeta" | "efectivo" | "transferencia";
  channel: "web" | "mostrador";
  /** Reparto: quién lo lleva y si ya salió. Sólo en domicilios. */
  courierId?: string | null;
  courierName?: string | null;
  outAt?: number | null;
};

/** Cobrado en el datáfono del mostrador, y no en línea: Bold confirma los dos igual. */
export const paidAtTerminal = (o: { payment: Order["payment"]; paymentMethod?: string | null }) =>
  o.payment === "tarjeta" && o.paymentMethod === "tarjeta";

/** Lo que ve el cliente y la barra: «En camino» es «listo» con el repartidor ya en la calle. */
export function displayStatus(order: Pick<Order, "status" | "mode" | "outAt">): string {
  if (order.mode === "envio" && order.status === "listo" && order.outAt) return "En camino";
  return STATUS_LABEL[order.status];
}

/** Avanzar y retroceder sólo se mueven entre las columnas del tablero. */
export function nextStatus(status: OrderStatus): BoardStatus | null {
  const i = (STATUSES as readonly string[]).indexOf(status);
  return i >= 0 && i < STATUSES.length - 1 ? STATUSES[i + 1] : null;
}

export function prevStatus(status: OrderStatus): BoardStatus | null {
  const i = (STATUSES as readonly string[]).indexOf(status);
  return i > 0 ? STATUSES[i - 1] : null;
}

/** Marca lo que la barra no puede pasar por alto. */
const ALERT_WORDS = ["alergia", "alérgic", "sin gluten", "celiac", "intoleran"];

export function alertsOf(order: Order): string[] {
  const found: string[] = [];
  const scan = (text?: string) => {
    if (!text) return;
    const low = text.toLowerCase();
    if (ALERT_WORDS.some((w) => low.includes(w))) found.push(text.trim());
  };
  scan(order.customer.notes);
  order.lines.forEach((l) => scan(l.options?.note));
  return found;
}

export function elapsedMinutes(from: number, now: number) {
  return Math.floor((now - from) / 60000);
}

export function formatClock(ms: number) {
  return new Date(ms).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
}

export type NewOrder = {
  lines: CartLine[];
  mode: DeliveryMode;
  storeId: string;
  customer: Customer;
  payment?: Order["payment"];
  channel?: Order["channel"];
};

/** Un pedido de ejemplo para probar el tablero sin pasar por la tienda. */
export function demoOrder(products: Product[], stores: Store[], ctx: PriceCtx): NewOrder {
  // Sólo lo que se puede vender: con al menos un tamaño con precio.
  const pool = products.filter(
    (p) => p.category !== "extras" && !p.soldOut && sizesFor(p, ctx).length > 0,
  );
  if (pool.length === 0 || stores.length === 0) {
    throw new Error("Hace falta al menos una bebida y una sede para crear un pedido de prueba.");
  }
  const pick = () => pool[Math.floor(Math.random() * pool.length)];
  const names = ["Camila Ruiz", "Andrés Peña", "Valentina Gómez", "Julián Mora", "Sara Cárdenas"];
  const addresses = [
    "Cra. 14 #12-40, apto 302",
    "Av. Bolívar #14-25, oficina 3",
    "Calle 21 Norte #18-06, torre B",
    "Cra. 19 #10-55",
  ];
  const notes = ["", "", "Sin popote, gracias", "Alergia a la nuez", "Tocar el timbre 2 veces"];
  const mode: DeliveryMode = Math.random() > 0.4 ? "envio" : "recoger";

  const lines: CartLine[] = Array.from({ length: 1 + Math.floor(Math.random() * 2) }, () => {
    const p = pick();
    // Un tamaño cualquiera de los que vende; el servidor recalcula el precio al guardar.
    const opciones = sizesFor(p, ctx);
    const size = opciones[Math.floor(Math.random() * opciones.length)].id;
    const precio = priceOf(p, size, ctx);
    return {
      key: `${p.id}-${Math.random().toString(36).slice(2, 7)}`,
      productId: p.id,
      name: p.name,
      color: p.color,
      basePrice: precio,
      unitPrice: precio,
      qty: 1 + Math.floor(Math.random() * 2),
      options: {
        size,
        base: "Leche de avena",
        sweet: "normal",
        extras: Math.random() > 0.6 ? ["Granola de la casa"] : [],
        note: "",
      },
    };
  });

  return {
    lines,
    mode,
    storeId: stores[Math.floor(Math.random() * stores.length)].id,
    customer: {
      name: names[Math.floor(Math.random() * names.length)],
      phone: `31${Math.floor(Math.random() * 9)} ${Math.floor(Math.random() * 900 + 100)} ${Math.floor(Math.random() * 9000 + 1000)}`,
      address:
        mode === "envio" ? addresses[Math.floor(Math.random() * addresses.length)] : undefined,
      notes: notes[Math.floor(Math.random() * notes.length)],
    },
    payment: Math.random() > 0.3 ? "tarjeta" : "efectivo",
    channel: "web",
  };
}
