"use server";

import { headers } from "next/headers";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { kioskSessions, orders } from "@/db/schema";
import {
  checkKioskPassword,
  clearKioskPassword,
  closeKioskSession,
  createKioskSession,
  getKioskSession,
  getKioskTransfer,
  kioskConfigured,
  setKioskPassword,
  setKioskTransfer,
  touchKiosk,
  type KioskSession,
} from "@/lib/kiosk";
import { checkPasswordStrength } from "@/lib/password";
import { clientIp, forgive, tooMany } from "@/lib/rate-limit";
import { safeError } from "@/lib/safe-error";
import { canTransfer, cleanTransfer, transferProblem, type TransferInfo } from "@/lib/transfer";
import { destroySession, getSessionUser, requireStaff, requireUser } from "@/lib/session";
import { loadSiteContent } from "./content";
import { createOrder } from "@/lib/create-order";
import { paymentsEnabled, startPayment } from "@/lib/payments";
import { resolveOrderReturn, type ReturnState } from "@/lib/settle-payment";
import type { CartLine } from "@/lib/cart";

/**
 * Quiosco: la pantalla de autopedido.
 *
 * Dos grupos de acciones. Las de abajo del todo las usa el equipo desde
 * /equipo y exigen rol admin. Las de arriba las usa la propia tablet y sólo
 * exigen que esté desbloqueada.
 */

/* ------------------------------------------------------------------ */
/* Lo que hace la tablet                                              */
/* ------------------------------------------------------------------ */

const MAX_INTENTOS = 10;
const VENTANA = 10 * 60 * 1000;

/**
 * Freno a la fuerza bruta. Va por IP, no global: con un contador único,
 * cualquiera podría gastar los diez intentos desde fuera y dejar a la tienda
 * sin poder montar su tablet.
 */
const frenado = async () => tooMany("quiosco", await clientIp(), MAX_INTENTOS, VENTANA);
const limpiarFreno = async () => forgive("quiosco", await clientIp());

const METODOS = ["tarjeta", "efectivo", "transferencia"] as const;
/** Lo que se tocó en la pantalla, sólo si es una de las tres opciones. */
const metodo = (v: unknown) => METODOS.find((m) => m === v);

/**
 * Convierte este aparato en quiosco.
 *
 * Con la clave, o sin ella si en este mismo aparato hay entrado un
 * administrador: es quien pone la clave, así que pedírsela no protege nada.
 *
 * Al hacerlo se cierra la sesión de equipo que hubiera aquí. La tablet queda
 * en manos de los clientes, y con la sesión abierta cualquiera podría escribir
 * /equipo y entrar al tablero.
 */
export async function unlockKiosk(
  password: string,
  storeId: string,
  label: string,
): Promise<{ ok: true } | { error: string }> {
  if (await frenado()) {
    return { error: "Demasiados intentos. Espera unos minutos." };
  }

  if (!(await kioskConfigured())) {
    return { error: "El quiosco no está activado. Actívalo desde el equipo, en «Quiosco»." };
  }

  // La sede tiene que existir de verdad: si no, los pedidos irían a una barra
  // que no está en ninguna parte.
  const site = await loadSiteContent();
  if (!site.stores.some((s) => s.id === storeId)) {
    return { error: "Elige una sede." };
  }

  const user = await getSessionUser();
  const admin = user?.role === "admin";
  if (!(admin && !password) && !(await checkKioskPassword(password))) {
    return { error: "Clave incorrecta." };
  }

  await limpiarFreno();
  await createKioskSession(storeId, label);
  if (user) await destroySession();
  return { ok: true };
}

/** Qué pantalla es ésta, para pintar la sede en la cabecera. */
export async function currentKiosk(): Promise<KioskSession | null> {
  return getKioskSession();
}

export async function lockKiosk(password: string): Promise<{ ok: true } | { error: string }> {
  // Salir también pide la clave: si no, cualquier cliente podría cerrar la
  // pantalla y dejar la tienda sin autopedido.
  if (await frenado()) return { error: "Demasiados intentos. Espera unos minutos." };
  if (!(await checkKioskPassword(password))) return { error: "Clave incorrecta." };
  await closeKioskSession();
  return { ok: true };
}

/**
 * Manda el pedido a la barra.
 *
 * Sin dirección, sin cuenta y sin teléfono: se pide de pie en el mostrador y
 * se paga ahí. Lo único que hace falta es un nombre para cantarlo.
 *
 * Los precios los recalcula `createOrder` contra el contenido publicado, igual
 * que en la tienda: la tablet manda una intención de compra, no una factura.
 *
 * `paymentMethod` es lo que el cliente toca en la pantalla -«voy a pagar con
 * tarjeta»-, no una confirmación de que ya pagó: por eso `payment` se queda
 * siempre en "pendiente" y es la barra quien cobra al entregar. `OrderCard`
 * tiene que seguir mostrando "Sin pagar" mientras `payment` diga eso, sin
 * importar qué traiga `paymentMethod`.
 */
export async function placeKioskOrder(
  lines: CartLine[],
  name: string,
  notes?: string,
  /** El total que la pantalla le enseñó a la persona. */
  expectedTotal?: number,
  paymentMethod?: "tarjeta" | "efectivo" | "transferencia",
): Promise<{ id: string } | { error: string }> {
  const kiosko = await getKioskSession();
  if (!kiosko) return { error: "Esta pantalla ya no está autorizada. Avisa a la barra." };

  const nombre = name.trim();
  if (!nombre) return { error: "Escribe un nombre para el pedido." };

  const res = await createOrder(
    {
      lines,
      mode: "recoger",
      storeId: kiosko.storeId,
      customer: { name: nombre.slice(0, 60), phone: "", notes: notes?.trim() || undefined },
      channel: "mostrador",
      // Si el equipo cambia un precio mientras alguien está pidiendo, mejor
      // rechazar y que lo rehaga que enseñarle un total en pantalla y cobrarle
      // otro distinto en la barra.
      expectedTotal,
    },
    { payment: "pendiente", paymentMethod: metodo(paymentMethod) },
  );

  if ("error" in res) return res;

  await touchKiosk(kiosko.id);
  return { id: res.id };
}

/* ------------------------------------------------------------------ */
/* Pagar ahora, desde la tablet                                       */
/* ------------------------------------------------------------------ */

/**
 * El mismo cobro en línea de la tienda, pero pensado para una pantalla que
 * no es del cliente: se crea el pedido en `pago`, se abre un link de Bold y
 * la tablet lo enseña como QR para pagar desde el celular (o lo abre en la
 * propia pantalla). El pedido no sale a la barra hasta que Bold confirme,
 * igual que en la web; si el cliente se arrepiente puede pasarlo a caja.
 *
 * La vuelta de Bold es `/quiosco?pedido=…`, y la sesión del quiosco viaja en
 * su cookie, así que la tablet sigue desbloqueada al volver.
 */
export async function startKioskPayment(
  lines: CartLine[],
  name: string,
  notes?: string,
  expectedTotal?: number,
): Promise<{ id: string; url: string } | { error: string }> {
  const kiosko = await getKioskSession();
  if (!kiosko) return { error: "Esta pantalla ya no está autorizada. Avisa a la barra." };
  if (!paymentsEnabled()) return { error: "El pago en línea no está disponible. Paga en caja." };

  const nombre = name.trim();
  if (!nombre) return { error: "Escribe un nombre para el pedido." };

  const created = await createOrder(
    {
      lines,
      mode: "recoger",
      storeId: kiosko.storeId,
      customer: { name: nombre.slice(0, 60), phone: "", notes: notes?.trim() || undefined },
      channel: "mostrador",
      expectedTotal,
    },
    { payment: "tarjeta", awaitingPayment: true },
  );
  if ("error" in created) return created;

  try {
    const { url, ref } = await startPayment({
      orderId: created.id,
      total: created.total,
      description: `Pedido ${created.id} · BLEND mostrador`,
      redirectUrl: `${await origen()}/quiosco?pedido=${created.id}`,
    });
    await db.update(orders).set({ paymentRef: ref }).where(eq(orders.id, created.id));
    await touchKiosk(kiosko.id);
    return { id: created.id, url };
  } catch (err) {
    // Sin link no hay cobro posible: se cierra ya y la tablet ofrece caja.
    await db
      .update(orders)
      .set({ status: "fallido", statusAt: new Date() })
      .where(eq(orders.id, created.id));
    console.error("[bold] quiosco: no se pudo crear el link:", safeError(err));
    return { error: "No se pudo abrir el pago en línea. Puedes pagar en caja." };
  }
}

/**
 * La tablet pregunta cada pocos segundos si el cliente ya pagó desde su
 * celular. Consulta a Bold si hace falta (en modo pruebas no hay webhook) y
 * aplica el resultado: es lo mismo que hace la página de vuelta.
 */
export async function kioskPaymentStatus(orderId: string): Promise<{ state: ReturnState }> {
  const kiosko = await getKioskSession();
  if (!kiosko) return { state: "failed" };
  if (!(await esDeEstaPantalla(orderId, kiosko))) return { state: "failed" };
  const { state } = await resolveOrderReturn(orderId);
  return { state };
}

/**
 * «Mejor pago en la caja»: el pedido sale a la barra ya, marcado sin pagar, como
 * cualquier pedido de mostrador. Sólo si todavía estaba esperando el cobro.
 * Si a pesar de todo el cliente paga el link desde el celular después,
 * `settlePayment` lo anota como pagado para que la barra no cobre dos veces.
 */
export async function kioskPayAtCounter(
  orderId: string,
  paymentMethod?: "tarjeta" | "efectivo" | "transferencia",
): Promise<{ ok: true } | { error: string }> {
  const kiosko = await getKioskSession();
  if (!kiosko) return { error: "Esta pantalla ya no está autorizada." };
  if (!(await esDeEstaPantalla(orderId, kiosko))) return { error: "Ese pedido no es de aquí." };

  const moved = await db
    .update(orders)
    .set({
      status: "nuevo",
      statusAt: new Date(),
      payment: "pendiente",
      paymentMethod: metodo(paymentMethod) ?? null,
    })
    .where(and(eq(orders.id, orderId), eq(orders.status, "pago")))
    .returning({ id: orders.id });
  if (moved.length > 0) return { ok: true };

  // Un cobro rechazado ya cerró el pedido. Decir que sí le daba al cliente un
  // número que la barra nunca veía: la tablet tiene que mandarlo de nuevo.
  const [row] = await db
    .select({ status: orders.status })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);
  return row && row.status !== "fallido"
    ? { ok: true }
    : { error: "Ese pago ya se cerró. Haz el pedido de nuevo." };
}

/** El cliente se fue o canceló: el pedido no sale a la barra. */
export async function kioskCancelPayment(orderId: string): Promise<{ ok: true }> {
  const kiosko = await getKioskSession();
  if (kiosko && (await esDeEstaPantalla(orderId, kiosko))) {
    await db
      .update(orders)
      .set({ status: "fallido", statusAt: new Date() })
      .where(and(eq(orders.id, orderId), eq(orders.status, "pago")));
  }
  return { ok: true };
}

/** Una tablet sólo toca pedidos de mostrador de su propia sede. */
async function esDeEstaPantalla(orderId: string, kiosko: KioskSession) {
  const [row] = await db
    .select({ channel: orders.channel, storeId: orders.storeId })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);
  return Boolean(row && row.channel === "mostrador" && row.storeId === kiosko.storeId);
}

/** La URL pública, para que Bold devuelva a la tablet a su propia pantalla. */
async function origen() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/* ------------------------------------------------------------------ */
/* Lo que hace el equipo                                              */
/* ------------------------------------------------------------------ */

export type KioskAdminResult = { ok: true; mensaje: string } | { error: string };

export type KioskRow = {
  id: string;
  storeId: string;
  label: string;
  createdAt: number;
  lastSeenAt: number | null;
};

async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") throw new Error("Sólo un administrador puede configurar el quiosco.");
  return user;
}

export type KioskTransferRow = { info: TransferInfo; by: string | null; at: number | null };

/**
 * La barra ve si está en marcha y a dónde se transfiere, que es lo que compara
 * con el comprobante; la lista de pantallas y quién cambió la cuenta, sólo un
 * administrador.
 */
export async function kioskStatus(): Promise<{
  activo: boolean;
  pantallas: KioskRow[];
  transferencia: KioskTransferRow;
}> {
  const user = await requireStaff();
  const transferencia = await getKioskTransfer();
  if (user.role !== "admin") {
    return {
      activo: await kioskConfigured(),
      pantallas: [],
      transferencia: { ...transferencia, by: null, at: null },
    };
  }
  const filas = await db
    .select()
    .from(kioskSessions)
    .orderBy(desc(kioskSessions.createdAt))
    .limit(50);

  return {
    activo: await kioskConfigured(),
    transferencia,
    pantallas: filas.map((f) => ({
      id: f.id,
      storeId: f.storeId,
      label: f.label,
      createdAt: f.createdAt.getTime(),
      lastSeenAt: f.lastSeenAt?.getTime() ?? null,
    })),
  };
}

export async function saveKioskPassword(password: string): Promise<KioskAdminResult> {
  const user = await requireAdmin();
  const flojo = checkPasswordStrength(password);
  if (flojo) return { error: flojo };

  await setKioskPassword(password, user.email);
  return { ok: true, mensaje: "Clave guardada. Las tablets ya conectadas siguen funcionando." };
}

/** La llave o la cuenta a la que transfieren los clientes. Vacío del todo la quita. */
export async function saveKioskTransfer(input: TransferInfo): Promise<KioskAdminResult> {
  const user = await requireAdmin();
  const info = cleanTransfer(input);
  const problem = transferProblem(info);
  if (problem) return { error: problem };
  await setKioskTransfer(info, user.email);
  return {
    ok: true,
    mensaje: canTransfer(info)
      ? "Guardado. Las tablets lo muestran en un minuto."
      : "Quitado. La tablet le dirá al cliente que pida los datos en la caja.",
  };
}

export async function disableKiosk(): Promise<KioskAdminResult> {
  await requireAdmin();
  await clearKioskPassword();
  return { ok: true, mensaje: "Clave quitada y todas las tablets desconectadas." };
}

/** Desconecta una pantalla concreta: la tablet que se quedó en un taxi. */
export async function revokeKiosk(id: string): Promise<KioskAdminResult> {
  await requireAdmin();
  await db.delete(kioskSessions).where(eq(kioskSessions.id, id));
  return { ok: true, mensaje: "Tablet desconectada." };
}
