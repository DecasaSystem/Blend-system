"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safe-next";
import { revalidatePath } from "next/cache";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { addresses, customers, orders } from "@/db/schema";
import { checkPasswordStrength, hashPassword, verifyPassword } from "@/lib/password";
import {
  createCustomerSession,
  destroyCustomerSession,
  getCustomer,
  requireCustomer,
} from "@/lib/customer-session";
import { verifyGoogleCredential } from "@/lib/google";
import { linkGoogleCustomer } from "@/lib/google-account";
import { clientIp, loginSucceeded, loginThrottled, tooMany } from "@/lib/rate-limit";
import { safeError } from "@/lib/safe-error";
import type { Order } from "@/lib/orders";

/** Cuentas de clientes: registro, entrada, direcciones y pedidos propios. */

export type AccountState = { error?: string };

export async function signUp(_prev: AccountState, formData: FormData): Promise<AccountState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const phone = String(formData.get("phone") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!name || !email || !password) return { error: "Faltan datos por llenar." };
  if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Ese correo no parece válido." };
  }

  const weak = checkPasswordStrength(password);
  if (weak) return { error: weak };

  // Holgado: en el Wi-Fi de la tienda varias personas salen por la misma IP.
  if (await tooMany("registro", await clientIp(), 20, 60 * 60_000)) {
    return { error: "Van muchos registros seguidos desde esta red. Prueba en un rato." };
  }

  const [existing] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(sql`lower(${customers.email}) = ${email}`)
    .limit(1);

  // Aquí sí se puede decir que el correo ya está: quien se registra necesita
  // saberlo, y de todos modos lo averiguaría intentándolo.
  if (existing) return { error: "Ya hay una cuenta con ese correo. Entra con tu contraseña." };

  const id = randomUUID();
  try {
    await db.insert(customers).values({
      id,
      email,
      name: name.slice(0, 120),
      phone: phone.slice(0, 40) || null,
      passwordHash: await hashPassword(password),
    });
  } catch (err) {
    // Dos registros a la vez con el mismo correo, o la base caída. El error
    // crudo lleva el correo y el hash de la contraseña: no puede ir al log.
    console.error("[cuenta] no se pudo crear:", safeError(err));
    return { error: "No se pudo crear la cuenta. Inténtalo otra vez." };
  }

  await createCustomerSession(id);
  redirect(safeNext(formData.get("next"), "/", "/cuenta"));
}

export async function signIn(_prev: AccountState, formData: FormData): Promise<AccountState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) return { error: "Escribe tu correo y tu contraseña." };
  if (await loginThrottled("cliente", email)) {
    return { error: "Demasiados intentos. Espera unos minutos." };
  }

  const [customer] = await db
    .select()
    .from(customers)
    .where(sql`lower(${customers.email}) = ${email}`)
    .limit(1);

  // Se verifica aunque no exista: si respondiéramos antes, el tiempo de
  // respuesta delataría qué correos tienen cuenta.
  const ok = await verifyPassword(password, customer?.passwordHash ?? "scrypt:00:00");

  /*
   * Una cuenta creada con Google no tiene contraseña: `password_hash` es nulo.
   * Ahí «correo o contraseña incorrectos» es literalmente falso y deja a la
   * persona probando contraseñas que nunca van a funcionar.
   *
   * Decirlo revela que ese correo tiene cuenta, que es justo lo que el mensaje
   * genérico evita. Se acepta el intercambio sólo en este caso: quien entró con
   * Google ya expuso lo mismo al pulsar el botón, y el coste de callarlo es que
   * no pueda entrar nunca.
   */
  if (customer && !customer.passwordHash && customer.googleId) {
    return { error: "Esta cuenta entra con Google. Usa el botón de arriba." };
  }

  if (!customer || !ok) return { error: "Correo o contraseña incorrectos." };

  await loginSucceeded("cliente", email);
  await db.update(customers).set({ lastLoginAt: new Date() }).where(eq(customers.id, customer.id));
  await createCustomerSession(customer.id);
  redirect(safeNext(formData.get("next"), "/", "/cuenta"));
}

export async function signOut() {
  await destroyCustomerSession();
  redirect("/");
}

/** Entrar con Google desde el navegador. */
export async function signInWithGoogle(credential: string, next?: string): Promise<AccountState> {
  let profile;
  try {
    profile = await verifyGoogleCredential(credential);
  } catch (err) {
    // Sólo el motivo: detrás de los dos puntos la librería pega el token entero
    // o el correo de quien intentaba entrar.
    console.warn("[google] token rechazado:", safeError(err).split(":")[0]);
    return { error: "No se pudo entrar con Google. Inténtalo otra vez." };
  }

  const id = await linkGoogleCustomer(profile);
  await createCustomerSession(id);
  redirect(safeNext(next, "/", "/cuenta"));
}

/** Los pedidos de quien está en sesión. Nunca los de otra persona. */
export async function myOrders(): Promise<Order[]> {
  const customer = await getCustomer();
  if (!customer) return [];

  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.customerId, customer.id))
    .orderBy(desc(orders.createdAt))
    .limit(50);

  return rows.map((row) => ({
    id: row.id,
    createdAt: row.createdAt.getTime(),
    statusAt: row.statusAt.getTime(),
    status: row.status,
    mode: row.mode,
    storeId: row.storeId,
    customer: row.customer,
    lines: row.lines,
    subtotal: row.subtotal,
    delivery: row.delivery,
    total: row.total,
    payment: row.payment,
    channel: row.channel,
    outAt: row.outAt ? row.outAt.getTime() : null,
  }));
}

export async function myAddresses() {
  const customer = await getCustomer();
  if (!customer) return [];
  return db
    .select()
    .from(addresses)
    .where(eq(addresses.customerId, customer.id))
    .orderBy(desc(addresses.createdAt));
}

export async function addAddress(_prev: AccountState, formData: FormData): Promise<AccountState> {
  const customer = await requireCustomer();
  const label = String(formData.get("label") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();

  if (!label || !address) return { error: "Ponle un nombre y escribe la dirección." };

  await db.insert(addresses).values({
    id: randomUUID(),
    customerId: customer.id,
    label: label.slice(0, 60),
    address: address.slice(0, 200),
    notes: notes.slice(0, 200) || null,
  });

  revalidatePath("/cuenta");
  return {};
}

export async function removeAddress(id: string) {
  const customer = await requireCustomer();
  // El filtro por cliente es lo que impide borrar la dirección de otra persona.
  await db
    .delete(addresses)
    .where(sql`${addresses.id} = ${id} and ${addresses.customerId} = ${customer.id}`);
  revalidatePath("/cuenta");
  return { ok: true };
}

/** Sellos: se cuentan los pedidos entregados, no se guarda un contador aparte. */
export async function myStamps() {
  const customer = await getCustomer();
  if (!customer) return { delivered: 0, toward: 0 };
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(sql`${orders.customerId} = ${customer.id} and ${orders.status} = 'entregado'`);
  const delivered = row?.n ?? 0;
  return { delivered, toward: delivered % 6 };
}
