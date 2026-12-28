import "server-only";

import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, customerSessions } from "@/db/schema";
import type { GoogleProfile } from "@/lib/google";

/**
 * Encuentra o crea la cuenta que corresponde a un perfil de Google.
 *
 * Vive aquí y no en `actions/account.ts`: allí, por ser un archivo
 * `"use server"`, era un endpoint público. Quien lo llamara a mano podía colgar
 * su propio Google de la cuenta de cualquier correo y luego entrar en ella.
 * Sólo puede recibir un perfil que Google ya firmó.
 *
 * Tres casos:
 *  - Ya entró antes con Google: se reconoce por su `googleId`, aunque haya
 *    cambiado el correo en Google.
 *  - Tenía cuenta con contraseña y el mismo correo: se vincula, no se duplica.
 *  - No existe: se crea.
 */
export async function linkGoogleCustomer(profile: GoogleProfile): Promise<string> {
  const [byGoogle] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.googleId, profile.googleId))
    .limit(1);

  if (byGoogle) {
    await db
      .update(customers)
      .set({ lastLoginAt: new Date() })
      .where(eq(customers.id, byGoogle.id));
    return byGoogle.id;
  }

  const [byEmail] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(sql`lower(${customers.email}) = ${profile.email}`)
    .limit(1);

  if (byEmail) {
    /*
     * Al registrarse con contraseña nadie comprueba que el correo sea suyo:
     * alguien pudo crear la cuenta con un correo ajeno y esperar a que su dueño
     * entrara con Google, para seguir dentro y ver sus pedidos y direcciones.
     * Google sí lo comprobó, así que desde aquí sólo se entra por Google: la
     * contraseña anterior deja de valer y se cierran las sesiones que hubiera.
     */
    await db
      .update(customers)
      .set({ googleId: profile.googleId, passwordHash: null, lastLoginAt: new Date() })
      .where(eq(customers.id, byEmail.id));
    await db.delete(customerSessions).where(eq(customerSessions.customerId, byEmail.id));
    return byEmail.id;
  }

  const id = randomUUID();
  await db.insert(customers).values({
    id,
    email: profile.email,
    name: profile.name.slice(0, 120),
    googleId: profile.googleId,
    // Sin contraseña: esta cuenta entra por Google.
    passwordHash: null,
    lastLoginAt: new Date(),
  });
  return id;
}
