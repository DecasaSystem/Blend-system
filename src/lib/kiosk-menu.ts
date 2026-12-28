import { KIOSK_FLAT, type KioskCategory, type KioskConfig, type Product } from "@/lib/content";
import type { SiteContent } from "@/lib/site";

/**
 * Qué productos salen al tocar cada botón del quiosco.
 *
 * Vive aquí para que la tablet y el panel del equipo lo calculen igual: lo que
 * el panel dice que sale es lo que el cliente ve.
 */

type Menu = Pick<SiteContent, "products" | "categories" | "dailyIds">;

const pick = (ids: string[], products: Product[]) =>
  ids.map((id) => products.find((p) => p.id === id)).filter((p) => p !== undefined);

/** Lo de una categoría dentro de un botón. Sin elegir nada, sale entera. */
export function kioskGroup(box: KioskCategory, categoryId: string, products: Product[]): Product[] {
  const ids = box.productsByCategory[categoryId] ?? [];
  const all = products.filter((p) => p.category === categoryId);
  return ids.length > 0 ? pick(ids, all) : all;
}

/** Todo lo que sale al tocar un botón, o sólo lo de una de sus categorías. */
export function kioskProducts(box: KioskCategory, menu: Menu, categoryId = "todo"): Product[] {
  if (box.useDaily) return pick(menu.dailyIds, menu.products);
  if (box.categoryIds.length === 0) {
    return pick(box.productsByCategory[KIOSK_FLAT] ?? [], menu.products);
  }
  if (categoryId !== "todo") return kioskGroup(box, categoryId, menu.products);
  return box.categoryIds.flatMap((id) => kioskGroup(box, id, menu.products));
}

/**
 * Las categorías recién creadas entran solas a los botones que ya mostraban
 * todo el menú. A uno que el equipo haya recortado no se le mete nada: si
 * «Combos» sólo trae combos, una categoría nueva no tiene por qué salir ahí.
 */
export function withNewCategories(
  kiosk: KioskConfig,
  before: { id: string }[],
  after: { id: string }[],
): KioskConfig {
  const fresh = after.filter((c) => !before.some((b) => b.id === c.id)).map((c) => c.id);
  if (fresh.length === 0) return kiosk;
  return {
    ...kiosk,
    categories: kiosk.categories.map((box) =>
      !box.useDaily && before.length > 0 && before.every((c) => box.categoryIds.includes(c.id))
        ? { ...box, categoryIds: [...new Set([...box.categoryIds, ...fresh])] }
        : box,
    ),
  };
}
