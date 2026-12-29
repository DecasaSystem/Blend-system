import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, customerSessions, passwordResets, pushSubscriptions } from "@/db/schema";
import { sendMail, siteUrl } from "@/lib/mail";

/**
 * Recuperar la contraseña de un cliente.
 *
 * Vive aquí y no en `actions/`: allí cada función exportada es un endpoint
 * público, y éstas reciben datos que ya se comprobaron.
 */

export const RESET_MINUTES = 30;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Si hay cuenta con ese correo, le manda un enlace. Si no, no hace nada ni lo dice. */
export async function sendResetLink(email: string) {
  const [customer] = await db
    .select({ id: customers.id, email: customers.email })
    .from(customers)
    .where(sql`lower(${customers.email}) = ${email}`)
    .limit(1);
  if (!customer) return;

  // En la base sólo queda el hash: con una copia de la tabla no se entra.
  const token = randomBytes(32).toString("base64url");
  await db.delete(passwordResets).where(lt(passwordResets.expiresAt, new Date()));
  await db.insert(passwordResets).values({
    id: hashToken(token),
    customerId: customer.id,
    expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000),
  });

  await sendMail({
    to: customer.email,
    subject: "Recupera tu contraseña",
    text: ["Pediste una contraseña nueva para tu cuenta de BLEND. Toca el botón para escribirla."],
    button: {
      label: "Escribir contraseña nueva",
      // Detrás de `#`: esa parte no viaja al servidor, así que el código no
      // queda en los registros de visitas de nadie.
      href: siteUrl(`/cuenta/nueva-clave#${token}`),
    },
    small: `El enlace dura ${RESET_MINUTES} minutos y sirve una sola vez. Si no lo pediste tú, no hagas nada: tu contraseña sigue igual.`,
  });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Pone la contraseña y echa a quien estuviera dentro: sesiones, enlaces
 * pendientes y avisos al celular. Todo o nada.
 */
async function applyPassword(tx: Tx, customerId: string, passwordHash: string) {
  await tx.update(customers).set({ passwordHash }).where(eq(customers.id, customerId));
  await tx.delete(customerSessions).where(eq(customerSessions.customerId, customerId));
  await tx.delete(passwordResets).where(eq(passwordResets.customerId, customerId));
  // El mismo aparato puede recibir además los avisos del equipo: esos se quedan.
  await tx
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.customerId, customerId), isNull(pushSubscriptions.userId)));
  await tx
    .update(pushSubscriptions)
    .set({ customerId: null })
    .where(eq(pushSubscriptions.customerId, customerId));
}

export async function setCustomerPassword(customerId: string, passwordHash: string) {
  await db.transaction((tx) => applyPassword(tx, customerId, passwordHash));
}

/** Gasta el enlace y pone la contraseña. Nulo si el enlace no vale, ya se usó o venció. */
export async function redeemReset(token: string, passwordHash: string) {
  return db.transaction(async (tx) => {
    // Borrarlo es lo que lo gasta: de dos intentos a la vez, sólo uno lo borra.
    const [reset] = await tx
      .delete(passwordResets)
      .where(and(eq(passwordResets.id, hashToken(token)), gt(passwordResets.expiresAt, new Date())))
      .returning({ customerId: passwordResets.customerId });
    if (!reset) return null;
    await applyPassword(tx, reset.customerId, passwordHash);
    const [customer] = await tx
      .select({ id: customers.id, email: customers.email })
      .from(customers)
      .where(eq(customers.id, reset.customerId));
    return customer ?? null;
  });
}

/** Avisa a la dueña de que su contraseña cambió, por si no fue ella. */
export async function sendPasswordChanged(email: string) {
  await sendMail({
    to: email,
    subject: "Tu contraseña cambió",
    text: [
      "La contraseña de tu cuenta de BLEND acaba de cambiar y se cerraron las demás sesiones.",
      "Si fuiste tú, no tienes que hacer nada.",
    ],
    button: { label: "No fui yo", href: siteUrl("/cuenta/recuperar") },
    small: "Con ese botón pides una contraseña nueva y sacas a quien haya entrado.",
  });
}
