import "server-only";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { discounts } from "@/db/schema";
import type { Discount } from "./discounts";

/** Todos los descuentos, prendidos y apagados, en el orden en que se crearon. */
export async function readDiscounts(): Promise<Discount[]> {
  return db
    .select({
      id: discounts.id,
      name: discounts.name,
      percent: discounts.percent,
      withExtras: discounts.withExtras,
      productIds: discounts.productIds,
      sizeIds: discounts.sizeIds,
      active: discounts.active,
    })
    .from(discounts)
    .orderBy(asc(discounts.createdAt));
}
