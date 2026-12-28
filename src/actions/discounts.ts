"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath, updateTag } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { discounts } from "@/db/schema";
import { readDiscounts } from "@/lib/discounts-db";
import { DISCOUNT_NAME_MAX, PERCENT, type Discount } from "@/lib/discounts";
import { requireStaff } from "@/lib/session";
import { SITE_TAG } from "@/lib/site";

/**
 * Descuentos: los crea y los cambia el equipo, y la tienda los enseña en el
 * acto. No hay borrador ni «Publicar»: guardar es publicar, y para dejar uno
 * listo sin que se vea está el interruptor de apagado.
 */

type Result = { discounts: Discount[] } | { error: string };

/** La tienda se sirve desde el servidor: hay que rehacerla para que se vea. */
async function published(): Promise<Result> {
  updateTag(SITE_TAG);
  revalidatePath("/", "layout");
  return { discounts: await readDiscounts() };
}

/** Lo que llega del navegador se comprueba aquí; el formulario sólo ayuda a no equivocarse. */
function clean(input: Discount): Omit<Discount, "id"> | { error: string } {
  const name = String(input?.name ?? "").trim().slice(0, DISCOUNT_NAME_MAX);
  if (!name) return { error: "Ponle un nombre al descuento." };
  const percent = Number(input.percent);
  if (!Number.isInteger(percent) || percent < PERCENT.min || percent > PERCENT.max) {
    return { error: `El porcentaje va de ${PERCENT.min} a ${PERCENT.max}, sin decimales.` };
  }
  const ids = Array.isArray(input.productIds) ? input.productIds : [];
  const productIds = [...new Set(ids.filter((x) => typeof x === "string" && x.length <= 120))].slice(
    0,
    1000,
  );
  if (productIds.length === 0) return { error: "Elige al menos un producto." };
  const sizeIds = [
    ...new Set(
      (Array.isArray(input.sizeIds) ? input.sizeIds : []).filter(
        (x) => typeof x === "string" && x.length <= 120,
      ),
    ),
  ].slice(0, 50);
  return {
    name,
    percent,
    withExtras: input.withExtras === true,
    productIds,
    sizeIds,
    active: input.active !== false,
  };
}

/** Crea uno nuevo (sin `id`) o cambia el que ya existe. */
export async function saveDiscount(input: Discount): Promise<Result> {
  const user = await requireStaff();
  const data = clean(input);
  if ("error" in data) return data;

  if (!input.id) {
    await db.insert(discounts).values({ id: randomUUID(), ...data, updatedBy: user.email });
    return published();
  }
  const rows = await db
    .update(discounts)
    .set({ ...data, updatedAt: new Date(), updatedBy: user.email })
    .where(eq(discounts.id, String(input.id)))
    .returning({ id: discounts.id });
  if (rows.length === 0) return { error: "Ese descuento ya no existe: otra persona lo borró." };
  return published();
}

export async function setDiscountActive(id: string, active: boolean): Promise<Result> {
  const user = await requireStaff();
  await db
    .update(discounts)
    .set({ active: active === true, updatedAt: new Date(), updatedBy: user.email })
    .where(eq(discounts.id, String(id)));
  return published();
}

export async function deleteDiscount(id: string): Promise<Result> {
  await requireStaff();
  await db.delete(discounts).where(eq(discounts.id, String(id)));
  return published();
}
