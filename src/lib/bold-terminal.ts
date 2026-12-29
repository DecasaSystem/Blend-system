import "server-only";

import { randomBytes } from "node:crypto";
import type { DatafonoConfig, Terminal } from "@/lib/datafono";
import { API_BASE, CURRENCY, eventPayment, TERMINAL_REF, type BoldEvent, type PaymentLookup } from "@/lib/payments";

/**
 * Cobrar en el datáfono — «API Integrations» de Bold.
 *
 * El servidor le pide el cobro a Bold por internet y Bold lo hace aparecer en
 * el datáfono; la tablet no se conecta con él. El resultado llega por el mismo
 * webhook que los links, con nuestra referencia dentro.
 *
 * Usa llaves propias, las de tipo «API datáfono» del panel de Bold, distintas
 * de las de los links:
 *   BOLD_DATAFONO_API_KEY     llave de identidad
 *   BOLD_DATAFONO_SECRET_KEY  llave secreta, firma los avisos (ver `payments.ts`)
 *
 * Un cobro enviado no se puede retirar desde aquí. Por eso ningún camino crea
 * otro pedido cuando éste queda en duda: pasa a la caja con su número, y si el
 * cobro entra después, `settlePayment` lo anota como pagado.
 *
 * https://developers.bold.co/api-integrations/integration
 */

const apiKey = process.env.BOLD_DATAFONO_API_KEY;

export const terminalEnabled = () => Boolean(apiKey);
/** Sin ella los avisos de Bold no se pueden comprobar y hay que ir a preguntarle. */
export const terminalSigned = () => Boolean(process.env.BOLD_DATAFONO_SECRET_KEY);

/** La referencia del cobro. Lleva azar: Bold no admite repetirla. */
export const terminalRef = (orderId: string) =>
  `${TERMINAL_REF}${orderId}-${randomBytes(4).toString("hex")}`;

/** Lo que contesta Bold, dicho para quien lo tiene que arreglar. */
const PROBLEMAS: Record<string, string> = {
  AP002: "Bold no aceptó el impuesto elegido.",
  AP003: "El cobro con tarjeta no está activo en tu cuenta de Bold.",
  AP004: "Ese datáfono no está habilitado en «Conexiones API» de la app de Bold.",
};

class BoldError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

async function call(path: string, body?: unknown): Promise<{ status: number; data: unknown }> {
  if (!apiKey) throw new BoldError("Faltan las llaves «API datáfono» de Bold.");
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `x-api-key ${apiKey}`, "Content-Type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new BoldError("Bold no respondió. Vuelve a intentarlo en un momento.");
  }
  const data = await res.json().catch(() => null);
  if (res.ok || res.status === 404) return { status: res.status, data };

  const errors = JSON.stringify((data as { errors?: unknown } | null)?.errors ?? data ?? "");
  console.error("[datáfono] Bold respondió", res.status, errors.slice(0, 500));
  if (res.status === 401 || res.status === 403) {
    throw new BoldError("Bold no aceptó la llave. Tiene que ser la de «API datáfono», de producción.");
  }
  const code = errors.match(/AP\d{3}/)?.[0];
  throw new BoldError(
    (code && PROBLEMAS[code]) ?? `Bold respondió con un error (${code ?? `HTTP ${res.status}`}).`,
    code,
  );
}

/** Los datáfonos habilitados para recibir cobros. */
export async function listTerminals(): Promise<Terminal[]> {
  const { data } = await call("/payments/binded-terminals");
  const list = (data as { payload?: { available_terminals?: Record<string, unknown>[] } } | null)?.payload
    ?.available_terminals;
  return (Array.isArray(list) ? list : [])
    .map((t) => ({
      model: String(t.terminal_model ?? ""),
      serial: String(t.terminal_serial ?? ""),
      name: String(t.name ?? t.terminal_serial ?? ""),
    }))
    .filter((t) => t.model && t.serial);
}

/** Hace aparecer un cobro con tarjeta en el datáfono. Lanza si Bold no lo aceptó. */
export async function chargeTerminal(
  terminal: Terminal,
  config: Pick<DatafonoConfig, "tax" | "email">,
  charge: { ref: string; total: number; description: string },
) {
  const total = Math.round(charge.total);
  const send = async (amount: Record<string, number>) => {
    const { status } = await call("/payments/app-checkout", {
      amount: { currency: CURRENCY, taxes: config.tax ? [{ type: config.tax }] : [], ...amount },
      payment_method: "POS",
      terminal_model: terminal.model,
      terminal_serial: terminal.serial,
      reference: charge.ref,
      user_email: config.email,
      description: charge.description.slice(0, 100),
    });
    if (status === 404) throw new BoldError("Bold no encontró ese datáfono.");
  };

  try {
    await send({ total_amount: total, tip_amount: 0 });
  } catch (err) {
    // La guía de Bold llama a estos campos de dos maneras. AP005 y AP006 son
    // «falta un campo» y «campo de otro tipo»: no se cobró nada, y se manda con
    // el otro nombre.
    if (!(err instanceof BoldError) || (err.code !== "AP005" && err.code !== "AP006")) throw err;
    await send({ total, tip: 0 });
  }
}

/**
 * Qué pasó con un cobro, preguntándole a Bold. Es el respaldo del webhook, y
 * Bold bloquea a quien abusa de él: quien llama tiene que espaciar.
 */
export async function lookupTerminal(ref: string): Promise<PaymentLookup> {
  const { data } = await call(
    `/payments/webhook/notifications/${encodeURIComponent(ref)}?is_external_reference=true`,
  );
  const list = (data as { notifications?: BoldEvent[] } | null)?.notifications;
  const mine = (Array.isArray(list) ? list : []).filter((e) => e?.data?.metadata?.reference === ref);

  // Una tarjeta rechazada y otra que pasó son dos avisos del mismo cobro: manda
  // la que pasó, salvo que después la hayan anulado.
  const voided = mine.find((e) => e.type === "VOID_APPROVED");
  const payments = mine.map(eventPayment).filter((p) => p !== null);
  const paid = payments.find((p) => p.status === "approved");
  if (paid && !voided) return paid;
  if (voided || payments.length > 0) return { status: "failed", reference: ref, amount: 0 };
  return { status: "open", reference: ref, amount: 0 };
}
