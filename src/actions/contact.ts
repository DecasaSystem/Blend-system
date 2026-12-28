"use server";

import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { after } from "next/server";
import { and, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { contactMessages } from "@/db/schema";
import {
  CONTACT_LIMITS,
  MOTIVES,
  type ContactInput,
  type ContactMessage,
} from "@/lib/contact";
import { pushToStaff } from "@/lib/push";
import { requireStaff } from "@/lib/session";

/**
 * Los mensajes del formulario de /contacto.
 *
 * Escribir es público: es para quien no tiene cuenta (con cuenta está el
 * chat). Leerlos y marcarlos exige sesión de barra o administrador. Se
 * contestan por fuera, al correo o al teléfono que dejó la persona.
 */

/** Freno contra el spam, en diez minutos: por aparato, por correo y en total. */
const WINDOW_MS = 10 * 60_000;
const MAX_PER_IP = 5;
const MAX_PER_EMAIL = 5;
const MAX_TOTAL = 60;

const hits = new Map<string, { count: number; until: number }>();
function throttled(ip: string) {
  const now = Date.now();
  // Sin esto el mapa crecería mientras el servidor siga vivo.
  if (hits.size > 500) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
  const e = hits.get(ip);
  if (!e || e.until < now) {
    hits.set(ip, { count: 1, until: now + WINDOW_MS });
    return false;
  }
  e.count++;
  return e.count > MAX_PER_IP;
}

const text = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "");

export async function sendContactMessage(
  input: ContactInput,
): Promise<{ ok: true } | { error: string }> {
  // Lo que llega es de cualquiera: no se confía ni en los tipos.
  const name = text(input?.name).replace(/\s+/g, " ");
  const email = text(input?.email).toLowerCase();
  const phone = text(input?.phone).replace(/\s+/g, " ");
  const body = text(input?.body);
  const motive = MOTIVES.find((m) => m === input?.motive) ?? "Otra cosa";

  if (!name) return { error: "Escribe tu nombre." };
  if (name.length > CONTACT_LIMITS.name) return { error: "Ese nombre es demasiado largo." };
  if (email.length > CONTACT_LIMITS.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Revisa el correo: ahí te vamos a contestar." };
  }
  if (phone.length > CONTACT_LIMITS.phone) return { error: "Revisa el teléfono." };
  if (!body) return { error: "Escribe tu mensaje." };
  if (body.length > CONTACT_LIMITS.body) {
    return { error: `El mensaje pasa de ${CONTACT_LIMITS.body} caracteres. Acórtalo un poco.` };
  }

  const tooMany = { error: "Van muchos mensajes seguidos. Espera unos minutos y vuelve a enviarlo." };
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (throttled(ip)) return tooMany;

  try {
    // El mapa de arriba es de cada instancia del servidor; esto vale para todas.
    const [recent] = await db
      .select({
        total: count(),
        mine: sql<number>`(count(*) filter (where ${contactMessages.email} = ${email}))::int`,
      })
      .from(contactMessages)
      .where(gt(contactMessages.createdAt, new Date(Date.now() - WINDOW_MS)));
    if (Number(recent.total) >= MAX_TOTAL || recent.mine >= MAX_PER_EMAIL) return tooMany;

    await db.insert(contactMessages).values({
      id: randomUUID(),
      motive,
      name,
      email,
      phone: phone || null,
      body,
    });
  } catch (err) {
    console.error("[contacto] no se pudo guardar:", err);
    return { error: "No se pudo enviar. Tu mensaje sigue aquí: inténtalo de nuevo." };
  }

  after(() =>
    pushToStaff({
      title: `${name} · ${motive}`,
      body: body.replace(/\s+/g, " ").slice(0, 120),
      url: "/equipo?ver=mensajes",
      tag: "contacto",
    }),
  );
  return { ok: true };
}

/** Los pendientes primero, y dentro de cada grupo el más reciente arriba. */
export async function listContactMessages(): Promise<ContactMessage[]> {
  await requireStaff();
  const rows = await db
    .select()
    .from(contactMessages)
    .orderBy(sql`${contactMessages.handledAt} is not null`, desc(contactMessages.createdAt))
    .limit(200);
  return rows.map((r) => ({
    id: r.id,
    motive: r.motive,
    name: r.name,
    email: r.email,
    phone: r.phone,
    body: r.body,
    createdAt: r.createdAt.getTime(),
    handledAt: r.handledAt ? r.handledAt.getTime() : null,
    handledBy: r.handledBy,
  }));
}

/** Cuántos quedan por atender, para el número de la pestaña. */
export async function contactPending(): Promise<number> {
  await requireStaff();
  const [row] = await db
    .select({ n: count() })
    .from(contactMessages)
    .where(isNull(contactMessages.handledAt));
  return Number(row?.n ?? 0);
}

export async function setContactHandled(
  id: string,
  handled: boolean,
): Promise<{ ok: true } | { error: string }> {
  const user = await requireStaff();
  await db
    .update(contactMessages)
    .set(handled ? { handledAt: new Date(), handledBy: user.name } : { handledAt: null, handledBy: null })
    .where(
      handled
        ? // Si dos lo marcan a la vez, queda el nombre del primero.
          and(eq(contactMessages.id, id), isNull(contactMessages.handledAt))
        : eq(contactMessages.id, id),
    );
  return { ok: true };
}
