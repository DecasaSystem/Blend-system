"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { createCustomerSession, requireCustomer } from "@/lib/customer-session";
import { mailEnabled } from "@/lib/mail";
import { checkPasswordStrength, hashPassword, verifyPassword } from "@/lib/password";
import {
  redeemReset,
  sendPasswordChanged,
  sendResetLink,
  setCustomerPassword,
} from "@/lib/password-reset";
import { clientIp, forgive, loginSucceeded, tooMany } from "@/lib/rate-limit";
import { safeError } from "@/lib/safe-error";

/** Contraseña de los clientes: pedir el enlace, usarlo y cambiarla con la cuenta abierta. */

const HOUR = 60 * 60_000;
const TEN_MIN = 10 * 60_000;

export type PasswordState = { error?: string; done?: boolean };

const field = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v : "";
};

/** Lo que se manda después de responder: si falla, sólo queda en el registro. */
function later(what: string, job: () => Promise<void>) {
  after(async () => {
    try {
      await job();
    } catch (err) {
      console.error(`[contraseña] ${what}:`, safeError(err));
    }
  });
}

export async function requestPasswordReset(
  _prev: PasswordState,
  form: FormData,
): Promise<PasswordState> {
  if (!mailEnabled()) return { error: "Por ahora no podemos enviar correos. Escríbele a la barra." };
  const email = field(form, "email").trim().toLowerCase();
  if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Ese correo no parece válido." };
  }

  // Se cuenta haya cuenta o no: que se frene tampoco puede delatarla.
  const ip = await clientIp();
  const [device, mail] = await Promise.all([
    tooMany("recuperar-ip", ip, 15, HOUR),
    tooMany("recuperar", email, 4, HOUR),
  ]);
  if (device || mail) {
    return { error: "Ya pediste varios enlaces. Revisa tu correo o prueba en una hora." };
  }

  // Buscar la cuenta y escribirle va después de contestar. Si no, con cuenta
  // tardaría más que sin ella y se sabría quién es cliente.
  later("no se pudo mandar el enlace", () => sendResetLink(email));
  return { done: true };
}

export async function resetPassword(_prev: PasswordState, form: FormData): Promise<PasswordState> {
  const token = field(form, "token");
  const password = field(form, "password");
  const expired = { error: "Este enlace ya no sirve: venció o ya se usó. Pide uno nuevo." };

  if (!/^[\w-]{43}$/.test(token)) return expired;
  const weak = checkPasswordStrength(password);
  if (weak) return { error: weak };
  if (await tooMany("usar-enlace", await clientIp(), 20, TEN_MIN)) {
    return { error: "Demasiados intentos. Espera unos minutos." };
  }

  let customer;
  try {
    customer = await redeemReset(token, await hashPassword(password));
  } catch (err) {
    console.error("[contraseña] no se pudo cambiar:", safeError(err));
    return { error: "No se pudo guardar. Inténtalo otra vez." };
  }
  if (!customer) return expired;

  const { id, email } = customer;
  await loginSucceeded("cliente", email.toLowerCase());
  if (mailEnabled()) later("no se pudo avisar del cambio", () => sendPasswordChanged(email));
  await createCustomerSession(id);
  redirect("/cuenta");
}

export async function changePassword(_prev: PasswordState, form: FormData): Promise<PasswordState> {
  const customer = await requireCustomer();
  const current = field(form, "current");
  const password = field(form, "password");
  if (!current || !password) return { error: "Escribe la contraseña actual y la nueva." };

  if (await tooMany("cambiar-clave", customer.id, 8, TEN_MIN)) {
    return { error: "Demasiados intentos. Espera unos minutos." };
  }
  const [row] = await db
    .select({ passwordHash: customers.passwordHash })
    .from(customers)
    .where(eq(customers.id, customer.id))
    .limit(1);
  if (!row?.passwordHash) return { error: "Esta cuenta entra con Google y no tiene contraseña." };
  if (!(await verifyPassword(current, row.passwordHash))) {
    return { error: "La contraseña actual no es ésa." };
  }

  const weak = checkPasswordStrength(password);
  if (weak) return { error: weak };
  if (password === current) return { error: "La nueva tiene que ser distinta de la actual." };

  try {
    await setCustomerPassword(customer.id, await hashPassword(password));
  } catch (err) {
    console.error("[contraseña] no se pudo cambiar:", safeError(err));
    return { error: "No se pudo guardar. Inténtalo otra vez." };
  }
  // Se cerraron todas las sesiones; este aparato sigue dentro con una nueva.
  await createCustomerSession(customer.id);
  await forgive("cambiar-clave", customer.id);
  if (mailEnabled()) {
    later("no se pudo avisar del cambio", () => sendPasswordChanged(customer.email));
  }
  return { done: true };
}
