import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { rateLimits } from "@/db/schema";
import { safeError } from "@/lib/safe-error";

/**
 * Freno contra los abusos: probar contraseñas, inundar la barra de pedidos,
 * gastar el asistente.
 *
 * Se cuenta en la base y no en memoria: en Vercel hay varias copias del
 * servidor y cada una tenía su propio contador, así que el tope real era el
 * tope por el número de copias, y volvía a cero en cada arranque.
 *
 * La clave se guarda con hash: esta tabla no tiene por qué saber la IP ni el
 * correo de nadie.
 */

const keyOf = (scope: string, id: string) =>
  createHash("sha256").update(`${scope}:${id}`).digest("hex");

/**
 * Cuenta un intento y dice si ya se pasó del tope. Sumar y mirar es una sola
 * instrucción: dos peticiones a la vez no se cuelan por el mismo hueco.
 *
 * Si la base falla se deja pasar: el freno es una ayuda, y no puede ser lo que
 * tumbe la tienda.
 */
export async function tooMany(scope: string, id: string, max: number, windowMs: number) {
  const key = keyOf(scope, id);
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowMs);
  try {
    const [row] = await db
      .insert(rateLimits)
      .values({ key, count: 1, resetAt })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          count: sql`case when ${rateLimits.resetAt} < now() then 1 else ${rateLimits.count} + 1 end`,
          resetAt: sql`case when ${rateLimits.resetAt} < now() then excluded.reset_at else ${rateLimits.resetAt} end`,
        },
      })
      .returning({ count: rateLimits.count });
    // De vez en cuando se barre lo vencido; no hace falta una tarea aparte.
    if (row.count === 1 && Math.random() < 0.05) {
      await db.delete(rateLimits).where(lt(rateLimits.resetAt, now));
    }
    return row.count > max;
  } catch (err) {
    console.error("[freno] no se pudo contar:", safeError(err));
    return false;
  }
}

/** Vuelve a cero: quien por fin acertó su contraseña no debe seguir frenado. */
export async function forgive(scope: string, id: string) {
  try {
    await db.delete(rateLimits).where(eq(rateLimits.key, keyOf(scope, id)));
  } catch {
    // Se vence solo.
  }
}

/** La IP de quien pide. En Vercel la pone la plataforma: no se puede inventar. */
export async function clientIp() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

const TEN_MIN = 10 * 60_000;

/**
 * El freno de las dos pantallas de entrar. Tres cuentas a la vez:
 *
 * - un aparato contra un correo: quien olvidó su contraseña, o la adivina;
 * - un correo desde donde sea: muchas máquinas contra la misma cuenta;
 * - un aparato contra muchos correos: probar listas de claves filtradas.
 *
 * El tope por IP es holgado porque en una red de celular, o en el Wi-Fi de la
 * tienda, mucha gente sale por la misma.
 */
export async function loginThrottled(kind: "equipo" | "cliente", email: string) {
  const ip = await clientIp();
  const [pair, mail, device] = await Promise.all([
    tooMany(`entrar-${kind}`, `${ip}:${email}`, 8, TEN_MIN),
    tooMany(`entrar-${kind}-correo`, email, 25, TEN_MIN),
    tooMany(`entrar-${kind}-ip`, ip, 25, TEN_MIN),
  ]);
  return pair || mail || device;
}

export async function loginSucceeded(kind: "equipo" | "cliente", email: string) {
  const ip = await clientIp();
  await Promise.all([
    forgive(`entrar-${kind}`, `${ip}:${email}`),
    forgive(`entrar-${kind}-correo`, email),
  ]);
}
