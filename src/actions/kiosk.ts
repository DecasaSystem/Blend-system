"use server";

import { headers } from "next/headers";
import { and, desc, eq, gt, inArray, like } from "drizzle-orm";
import { db } from "@/db";
import { kioskSessions, orders } from "@/db/schema";
import {
  checkKioskPassword,
  clearKioskPassword,
  closeKioskSession,
  createKioskSession,
  getKioskSession,
  getKioskTerminal,
  getKioskTransfer,
  kioskConfigured,
  setKioskPassword,
  setKioskTerminal,
  setKioskTransfer,
  touchKiosk,
  type KioskSession,
} from "@/lib/kiosk";
import { chargeTerminal, listTerminals, terminalEnabled, terminalRef, terminalSigned } from "@/lib/bold-terminal";
import { cleanDatafono, datafonoProblem, hasDatafono, type DatafonoConfig, type Terminal } from "@/lib/datafono";
import { checkPasswordStrength } from "@/lib/password";
import { clientIp, forgive, tooMany } from "@/lib/rate-limit";
import { safeError } from "@/lib/safe-error";
import { canTransfer, cleanTransfer, transferProblem, type TransferInfo } from "@/lib/transfer";
import { destroySession, getSessionUser, requireStaff, requireUser } from "@/lib/session";
import { loadSiteContent } from "./content";
import { createOrder } from "@/lib/create-order";
import { paymentsEnabled, startPayment, TERMINAL_REF } from "@/lib/payments";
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

/** Lo que se le guarda el datáfono a un pedido antes de dárselo al siguiente. */
const TURNO_MS = 5 * 60_000;

/**
 * Pagar con tarjeta ahí mismo: el cobro aparece en el datáfono de la sede y el
 * pedido espera en `pago` hasta que Bold avise.
 *
 * Si el datáfono está ocupado con otro pedido, o Bold no acepta el cobro, este
 * mismo pedido sale a la barra para pagarlo en la caja (`enCaja`). No se crea
 * otro: si el cobro llegó a salir en el datáfono y lo pagan, se anota en éste.
 */
export async function startKioskTerminal(
  lines: CartLine[],
  name: string,
  notes?: string,
  expectedTotal?: number,
): Promise<{ id: string; enCaja: boolean } | { error: string }> {
  const kiosko = await getKioskSession();
  if (!kiosko) return { error: "Esta pantalla ya no está autorizada. Avisa a la barra." };

  const nombre = name.trim();
  if (!nombre) return { error: "Escribe un nombre para el pedido." };

  const config = terminalEnabled() ? (await getKioskTerminal()).info : null;
  const terminal =
    config && Object.hasOwn(config.stores, kiosko.storeId) ? config.stores[kiosko.storeId] : null;
  const libre = terminal && config ? !(await terminalBusy(config, terminal)) : false;

  const created = await createOrder(
    {
      lines,
      mode: "recoger",
      storeId: kiosko.storeId,
      customer: { name: nombre.slice(0, 60), phone: "", notes: notes?.trim() || undefined },
      channel: "mostrador",
      expectedTotal,
    },
    libre
      ? { payment: "tarjeta", paymentMethod: "tarjeta", awaitingPayment: true }
      : { payment: "pendiente", paymentMethod: "tarjeta" },
  );
  if ("error" in created) return created;
  await touchKiosk(kiosko.id);
  if (!libre || !terminal || !config) return { id: created.id, enCaja: true };

  try {
    // La referencia se guarda antes de cobrar: el aviso puede llegar enseguida.
    const ref = terminalRef(created.id);
    await db.update(orders).set({ paymentRef: ref }).where(eq(orders.id, created.id));
    await chargeTerminal(terminal, config, {
      ref,
      total: created.total,
      description: `Pedido ${created.id} · BLEND mostrador`,
    });
    return { id: created.id, enCaja: false };
  } catch (err) {
    console.error("[datáfono] no se pudo cobrar:", safeError(err));
    const res = await kioskPayAtCounter(created.id, "tarjeta");
    return "error" in res ? res : { id: created.id, enCaja: true };
  }
}

/** ¿Hay otro pedido esperando en ese datáfono? Dos a la vez y alguien paga el del otro. */
async function terminalBusy(config: DatafonoConfig, terminal: Terminal) {
  const sedes = Object.keys(config.stores).filter((s) => config.stores[s].serial === terminal.serial);
  const [otro] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.status, "pago"),
        like(orders.paymentRef, `${TERMINAL_REF}%`),
        inArray(orders.storeId, sedes),
        gt(orders.createdAt, new Date(Date.now() - TURNO_MS)),
      ),
    )
    .limit(1);
  return Boolean(otro);
}

/**
 * La tablet pregunta cada pocos segundos si el cliente ya pagó, desde su
 * celular o en el datáfono. Consulta a Bold si hace falta (en modo pruebas no hay webhook) y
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
 * Si a pesar de todo el cliente paga el link o el datáfono después,
 * `settlePayment` lo anota como pagado para que la barra no cobre dos veces.
 */
export async function kioskPayAtCounter(
  orderId: string,
  paymentMethod?: "tarjeta" | "efectivo" | "transferencia",
): Promise<{ ok: true; pagado: boolean } | { error: string }> {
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
  if (moved.length > 0) return { ok: true, pagado: false };

  // Un cobro rechazado ya cerró el pedido. Decir que sí le daba al cliente un
  // número que la barra nunca veía: la tablet tiene que mandarlo de nuevo.
  const [row] = await db
    .select({ status: orders.status, payment: orders.payment })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);
  // Y si la plata entró justo antes de tocar el botón, no hay que cobrarle otra vez.
  return row && row.status !== "fallido"
    ? { ok: true, pagado: row.payment !== "pendiente" }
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

export type KioskTerminalRow = {
  /** Si el servidor tiene las llaves «API datáfono», y la que firma los avisos. */
  llaves: boolean;
  firma: boolean;
  info: DatafonoConfig;
  by: string | null;
  at: number | null;
};

/**
 * La barra ve si está en marcha y a dónde se transfiere, que es lo que compara
 * con el comprobante; la lista de pantallas y quién cambió la cuenta, sólo un
 * administrador.
 */
export async function kioskStatus(): Promise<{
  activo: boolean;
  pantallas: KioskRow[];
  transferencia: KioskTransferRow;
  datafono: KioskTerminalRow;
}> {
  const user = await requireStaff();
  const [transferencia, terminal] = await Promise.all([getKioskTransfer(), getKioskTerminal()]);
  const datafono = { llaves: terminalEnabled(), firma: terminalSigned(), ...terminal };
  if (user.role !== "admin") {
    return {
      activo: await kioskConfigured(),
      pantallas: [],
      transferencia: { ...transferencia, by: null, at: null },
      datafono: { ...datafono, info: { ...datafono.info, email: "" }, by: null, at: null },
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
    datafono,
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

/** Los datáfonos que Bold deja usar, para elegir cuál va en cada sede. */
export async function findKioskTerminals(): Promise<{ terminals: Terminal[] } | { error: string }> {
  await requireAdmin();
  try {
    return { terminals: await listTerminals() };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "No se pudo consultar a Bold." };
  }
}

/** Qué datáfono cobra en cada sede. Sin ninguno, la tarjeta se paga en la caja. */
export async function saveKioskTerminal(input: DatafonoConfig): Promise<KioskAdminResult> {
  const user = await requireAdmin();
  const info = cleanDatafono(input);
  const problem = datafonoProblem(info);
  if (problem) return { error: problem };

  if (hasDatafono(info)) {
    const site = await loadSiteContent();
    if (Object.keys(info.stores).some((id) => !site.stores.some((s) => s.id === id))) {
      return { error: "Esa sede ya no existe. Recarga la página." };
    }
    const found = await findKioskTerminals();
    if ("error" in found) return found;
    const known = (t: Terminal) => found.terminals.some((f) => f.serial === t.serial && f.model === t.model);
    if (!Object.values(info.stores).every(known)) {
      return { error: "Bold ya no muestra ese datáfono. Búscalo otra vez." };
    }
  }

  await setKioskTerminal(info, user.email);
  return {
    ok: true,
    mensaje: hasDatafono(info)
      ? "Guardado. Las tablets lo ofrecen en un minuto."
      : "Quitado. La tarjeta se paga en la caja.",
  };
}

/** Un cobro de verdad, el más pequeño que deja Bold, para ver si el datáfono responde. */
export async function testKioskTerminal(storeId: string): Promise<KioskAdminResult> {
  await requireAdmin();
  const { info } = await getKioskTerminal();
  if (!Object.hasOwn(info.stores, storeId)) return { error: "Guarda primero el datáfono de esa sede." };
  try {
    await chargeTerminal(info.stores[storeId], info, {
      ref: terminalRef("PRUEBA"),
      total: 1000,
      description: "Prueba del quiosco · BLEND",
    });
  } catch (err) {
    return { error: err instanceof Error ? err.message : "No se pudo mandar el cobro." };
  }
  return { ok: true, mensaje: "Enviado. Mira el datáfono: debe pedir $ 1.000. Cancélalo ahí para no pagarlo." };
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
