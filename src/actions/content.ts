"use server";

import { revalidatePath, updateTag } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { siteContent, SITE_ROW_ID } from "@/db/schema";
import { readDiscounts } from "@/lib/discounts-db";
import { defaultSite, normalizeSite, siteFrom, SITE_TAG, type SiteContent } from "@/lib/site";
import { withNewCategories } from "@/lib/kiosk-menu";
import type { KioskConfig } from "@/lib/content";
import { requireStaff } from "@/lib/session";
import { safeError } from "@/lib/safe-error";
import { siteProblem } from "@/lib/site-guard";

/**
 * Contenido del sitio. Una fila con el objeto entero: la misma forma que tenía
 * en el navegador, así que el editor no cambia.
 */

/**
 * Los cold starts de Vercel a veces fallan la primera conexión a Aiven. Un
 * solo reintento tras una pausa corta recupera la mayoría de esos casos sin
 * que el usuario note nada.
 */
async function tryLoadRow() {
  const [row] = await db
    .select()
    .from(siteContent)
    .where(eq(siteContent.id, SITE_ROW_ID))
    .limit(1);
  return row ?? null;
}

export async function loadSiteContent(): Promise<SiteContent> {
  const [site, discounts] = await Promise.all([
    loadContent(),
    // Sin descuentos la tienda sigue vendiendo. Al pagar no se cobra de más:
    // el total no coincidiría con el que vio el cliente y se le avisa.
    readDiscounts().catch((e) => {
      console.error("[loadSiteContent] No se pudieron leer los descuentos:", safeError(e));
      return [];
    }),
  ]);
  return { ...site, discounts };
}

async function loadContent(): Promise<SiteContent> {
  const base = defaultSite();
  try {
    let row = await tryLoadRow();
    if (!row) {
      await new Promise((r) => setTimeout(r, 2000));
      row = await tryLoadRow();
    }
    // Mezcla superficial + normalización: si el código añade una sección o un
    // campo nuevo (como `productIds`), aparece aunque el equipo tenga contenido
    // guardado de antes.
    return row ? siteFrom(row.data) : base;
  } catch (e) {
    // Si la base no responde, la tienda sigue en pie con los valores de
    // fábrica. El error queda en los Function Logs de Vercel para diagnosticar;
    // antes se tragaba en silencio y parecía que "no se había guardado nada".
    console.error("[loadSiteContent] No se pudo leer site_content:", safeError(e));
    return base;
  }
}

export async function saveSiteContent(
  content: SiteContent,
): Promise<{ ok: true } | { error: string }> {
  const user = await requireStaff();
  // Con estos precios se cobra: se revisan aquí aunque el editor ya lo haga.
  const problem = siteProblem(content);
  if (problem) return { error: problem };
  // Los descuentos viven en su tabla: la copia que trae el editor puede ser vieja.
  // El quiosco se edita en su propio apartado: manda lo que haya guardado, más
  // las categorías que se acaben de crear aquí.
  const base = defaultSite();
  const row = await tryLoadRow();
  const before = row ? siteFrom(row.data) : base;
  const data: SiteContent = {
    ...content,
    discounts: [],
    // Un editor abierto desde antes de que existieran no los manda: no se borran.
    sides: content.sides ?? before.sides,
    kiosk: withNewCategories(before.kiosk, before.categories, content.categories),
  };

  const written = await db
    .insert(siteContent)
    .values({ id: SITE_ROW_ID, data, updatedBy: user.email })
    .onConflictDoUpdate({
      target: siteContent.id,
      set: { data, updatedAt: new Date(), updatedBy: user.email },
    })
    .returning({ id: siteContent.id, updatedAt: siteContent.updatedAt });

  if (written.length === 0) {
    console.error("[saveSiteContent] El upsert no devolvió fila: no se guardó nada.");
    return { error: "No se pudo guardar el contenido. Intenta de nuevo." };
  }

  // La tienda se sirve desde el servidor: hay que rehacerla para que se vea.
  updateTag(SITE_TAG);
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Guarda sólo lo del quiosco, sin tocar el resto del contenido: alguien puede
 * estar publicando el menú a la vez. Va en una sola sentencia por eso mismo.
 */
export async function saveKioskConfig(
  config: KioskConfig,
): Promise<{ ok: true } | { error: string }> {
  const user = await requireStaff();
  const next = { ...defaultSite(), kiosk: config };
  const problem = siteProblem(next);
  if (problem) return { error: problem };
  const site = normalizeSite(next);
  await db
    .insert(siteContent)
    .values({ id: SITE_ROW_ID, data: site, updatedBy: user.email })
    .onConflictDoUpdate({
      target: siteContent.id,
      set: {
        data: sql`jsonb_set(${siteContent.data}, '{kiosk}', excluded.data -> 'kiosk')`,
        updatedAt: new Date(),
        updatedBy: user.email,
      },
    });
  updateTag(SITE_TAG);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Borra todo lo publicado y no se deshace: sólo un administrador. */
export async function resetSiteContent(): Promise<{ ok: true } | { error: string }> {
  const user = await requireStaff();
  if (user.role !== "admin") {
    return { error: "Sólo un administrador puede restaurar el contenido." };
  }
  await db.delete(siteContent).where(eq(siteContent.id, SITE_ROW_ID));
  updateTag(SITE_TAG);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function siteContentMeta() {
  await requireStaff();
  const [row] = await db
    .select({ updatedAt: siteContent.updatedAt, updatedBy: siteContent.updatedBy })
    .from(siteContent)
    .where(eq(siteContent.id, SITE_ROW_ID))
    .limit(1);
  return row ?? null;
}
