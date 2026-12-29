"use server";

import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safe-next";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { verifyPassword } from "@/lib/password";
import { loginSucceeded, loginThrottled } from "@/lib/rate-limit";
import { createSession, destroySession } from "@/lib/session";

/**
 * Entrar y salir.
 *
 * El mensaje de error es siempre el mismo, diga lo que diga el fallo: si
 * distinguiéramos "no existe ese correo" de "contraseña incorrecta", cualquiera
 * podría averiguar qué correos tienen cuenta.
 */

export type SignInState = { error?: string };

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) return { error: "Escribe tu correo y tu contraseña." };

  if (await loginThrottled("equipo", email)) {
    return { error: "Demasiados intentos. Espera unos minutos y vuelve a probar." };
  }

  const [user] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);

  // Se verifica igual aunque no exista el usuario: si respondiéramos antes,
  // el tiempo de respuesta delataría qué correos están registrados.
  const fallback = "scrypt:00:00";
  const ok = await verifyPassword(password, user?.passwordHash ?? fallback);

  if (!user || !ok) return { error: "Correo o contraseña incorrectos." };

  await loginSucceeded("equipo", email);
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  await createSession(user.id);
  redirect(safeNext(formData.get("next"), "/equipo", "/equipo"));
}

export async function signOut() {
  await destroySession();
  redirect("/equipo/login");
}
