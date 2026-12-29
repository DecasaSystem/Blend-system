import "server-only";

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { counters, orders, ORDER_COUNTER } from "@/db/schema";
import { plainText, repriceLines, totals, type CartLine, type DeliveryMode } from "@/lib/cart";
import { getSessionUser } from "@/lib/session";
import { getKioskSession } from "@/lib/kiosk";
import { getCustomer } from "@/lib/customer-session";
import type { Customer, Order } from "@/lib/orders";
import { loadSiteForCheckout } from "@/lib/load-site";
import { paymentsEnabled } from "@/lib/payments";
import { clientIp, tooMany } from "@/lib/rate-limit";
import { safeError } from "@/lib/safe-error";
import { after } from "next/server";
import { pushToStaff } from "@/lib/push";

/**
 * El motor de crear un pedido, compartido por la web pública, el pago con
 * tarjeta y el quiosco.
 *
 * Vive en `server-only`, no en un archivo `"use server"`. Es la diferencia
 * que importa: en un archivo con `"use server"`, cualquier función exportada
 * se convierte automáticamente en un endpoint HTTP público, invocable
 * directamente por cualquiera sin pasar por la interfaz -así es como
 * funcionan las Server Actions de Next-. `createOrder` recibe cómo se pagó
 * como segundo argumento aparte, decidido por quien la llama en el servidor,
 * y eso sólo protege algo si `createOrder` en sí no se puede invocar desde
 * fuera. `server-only` lo garantiza: es sólo una función importable desde
 * otro código de servidor, nunca una ruta.
 *
 * `src/actions/orders.ts` la envuelve en `placeOrder`, la única forma pública
 * de llegar hasta aquí, que fuerza siempre "pendiente".
 */

export type PlaceOrderInput = {
  lines: CartLine[];
  mode: DeliveryMode;
  storeId: string;
  customer: Customer;
  channel?: Order["channel"];
  /**
   * El total que el cliente tenía en pantalla. Si el servidor calcula otro
   * —porque el equipo cambió un precio a mitad de compra— no se cobra a ciegas:
   * se rechaza para que lo vuelva a mirar.
   */
  expectedTotal?: number;
};

/** Lo que sólo puede decidir el servidor, nunca quien manda el pedido. */
export type TrustedOrderState = {
  payment: Order["payment"];
  paymentMethod?: Order["paymentMethod"];
  /** Con tarjeta el pedido nace en `pago` y no sale al tablero hasta cobrarse. */
  awaitingPayment?: boolean;
};

/** Número de pedido consecutivo, a prueba de dos compras a la vez. */
async function nextOrderId() {
  const [row] = await db
    .insert(counters)
    .values({ name: ORDER_COUNTER, value: 1043 })
    .onConflictDoUpdate({
      target: counters.name,
      set: { value: sql`${counters.value} + 1` },
    })
    .returning({ value: counters.value });
  return `B-${row.value}`;
}

export async function createOrder(
  input: PlaceOrderInput,
  trusted: TrustedOrderState,
): Promise<{ id: string; total: number } | { error: string }> {
  if (!Array.isArray(input?.lines) || input.lines.length === 0) {
    return { error: "El pedido está vacío." };
  }

  /*
   * TypeScript no existe cuando el pedido llega: `mode` puede ser cualquier
   * cosa. Con `["envio"]` —una lista— las comparaciones de abajo decían que no
   * era un domicilio y Postgres lo guardaba como «envio»: un domicilio sin
   * pagar y sin dirección, listo para salir a la calle.
   */
  const mode = input.mode;
  if (mode !== "envio" && mode !== "recoger") {
    return { error: "Elige si es a domicilio o para recoger." };
  }

  // Los domicilios se pagan en línea: el repartidor no cobra. Sin pasarela
  // configurada no hay alternativa, y se acepta al recibir como siempre.
  if (mode === "envio" && !trusted.awaitingPayment && paymentsEnabled()) {
    return { error: "Los domicilios se pagan en línea al hacer el pedido." };
  }

  /*
   * Un pedido de mostrador no lleva teléfono: se pide de pie en la barra y se
   * recoge ahí mismo. Pero el canal no puede decidirlo quien envía el pedido,
   * o cualquiera desde la web se declararía «mostrador» para saltarse el
   * teléfono y la barra se quedaría sin forma de avisar. Así que se comprueba
   * que venga de una pantalla de quiosco autorizada, o de alguien del equipo
   * tomando el pedido a mano.
   */
  const mostrador =
    input.channel === "mostrador" && Boolean((await getKioskSession()) ?? (await getSessionUser()));

  const who: Customer = {
    name: plainText(input.customer?.name, 120),
    phone: plainText(input.customer?.phone, 40),
    address: plainText(input.customer?.address, 200) || undefined,
    notes: plainText(input.customer?.notes, 300) || undefined,
  };
  if (!who.name) return { error: "Falta el nombre." };
  if (!mostrador && who.phone.replace(/\D/g, "").length < 7) {
    return { error: "Revisa el teléfono: es por donde te avisamos." };
  }
  if (mode === "envio" && !who.address) {
    return { error: "Falta la dirección de entrega." };
  }

  /*
   * Freno: sin él, cualquiera llena el tablero de pedidos falsos y los de
   * verdad se pierden entre ellos. Holgado, porque varias personas comparten
   * IP en el Wi-Fi de la tienda. El mostrador no cuenta: ya está autorizado.
   */
  if (!mostrador && (await tooMany("pedido", await clientIp(), 15, 10 * 60_000))) {
    return { error: "Van muchos pedidos seguidos desde esta red. Espera unos minutos o llámanos." };
  }

  // Los importes se recalculan en el servidor contra el contenido publicado:
  // los que manda el navegador son sólo para pintar, nunca para cobrar.
  let site;
  try {
    site = await loadSiteForCheckout();
  } catch (err) {
    console.error("[pedido] no se pudieron leer los precios:", safeError(err));
    return { error: "No pudimos confirmar los precios. Inténtalo otra vez en un momento." };
  }

  // La sede del mostrador sale de su propia sesión; la de la web, de quien pide.
  if (!mostrador && !site.stores.some((s) => s.id === input.storeId)) {
    return { error: "Esa sede ya no existe. Elige otra." };
  }

  const repriced = repriceLines(input.lines, site);
  if ("error" in repriced) return repriced;

  // Numeradas aquí: la clave que trae el navegador puede venir repetida.
  const lines = repriced.lines.map((l, i) => ({ ...l, key: `l${i}` }));
  const t = totals(lines, mode, site.pricing);

  if (typeof input.expectedTotal === "number" && input.expectedTotal !== t.total) {
    return { error: "Los precios cambiaron mientras pedías. Revisa el total antes de pagar." };
  }

  const id = await nextOrderId();

  /*
   * El cliente sale de la sesión, no de lo que mande el navegador: si no,
   * cualquiera podría colgar un pedido de la cuenta de otra persona.
   *
   * En mostrador no se cuelga de nadie. La tablet del quiosco es un navegador
   * compartido: si alguien entró a su cuenta en esa pantalla, todos los
   * pedidos que vinieran después se le habrían atribuido —y le habrían salido
   * en su historial pedidos de desconocidos.
   */
  const customer = mostrador ? null : await getCustomer();

  await db.insert(orders).values({
    id,
    customerId: customer?.id ?? null,
    mode,
    storeId: String(input.storeId),
    customer: who,
    lines,
    subtotal: t.subtotal,
    delivery: t.delivery,
    total: t.total,
    payment: trusted.payment,
    paymentMethod: trusted.paymentMethod ?? null,
    channel: mostrador ? "mostrador" : "web",
    status: trusted.awaitingPayment ? "pago" : "nuevo",
  });

  // Si ya sale a la barra, se avisa a quien tenga los avisos en el celular.
  // Los que esperan pago avisan cuando se confirma (settlePayment).
  if (!trusted.awaitingPayment) {
    after(() =>
      pushToStaff({
        title: `Pedido nuevo ${id}`,
        body: `${who.name} · ${mode === "envio" ? "domicilio" : "recoger"} · ${t.total.toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 })}`,
        url: "/equipo",
        tag: `nuevo-${id}`,
      }),
    );
  }

  return { id, total: t.total };
}
