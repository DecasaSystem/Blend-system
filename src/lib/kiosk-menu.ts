import { KIOSK_FLAT, type KioskCategory, type KioskConfig, type Product, type Size } from "@/lib/content";
import type { SiteContent } from "@/lib/site";
import type { Discount } from "@/lib/discounts";
import {
  badOffers,
  dayDeal,
  dayPrice,
  priceOf,
  salePrice,
  sizesFor,
  type CartLine,
  type LineOptions,
} from "@/lib/cart";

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

/* ------------------------------------------------------------------
   Los pasillos: la columna de categorías que el cliente tiene siempre a la vista
------------------------------------------------------------------ */

/** Una parada de la columna del quiosco, con lo que se vende en ella. */
export type KioskAisle = {
  id: string;
  name: string;
  /** Sólo los botones que son su propia parada traen dibujo; una categoría, no. */
  icon?: string;
  color?: string;
  daily: boolean;
  products: Product[];
};

type AisleMenu = Menu & Pick<SiteContent, "kiosk">;

/**
 * Todo lo que ofrece el quiosco, en una sola lista de paradas.
 *
 * Los botones del equipo pueden repetir categorías entre ellos («Batidos» y
 * «Combos» con las mismas trece): aquí cada una sale una vez. Lo que se queda
 * sin productos no sale: sería un callejón sin salida.
 */
export function kioskAisles(menu: AisleMenu): KioskAisle[] {
  const out: KioskAisle[] = [];
  for (const box of menu.kiosk.categories) {
    const own = { name: box.name, icon: box.icon, color: box.color };
    if (box.useDaily || box.categoryIds.length === 0) {
      out.push({ id: box.id, ...own, daily: Boolean(box.useDaily), products: kioskProducts(box, menu) });
      continue;
    }
    for (const id of box.categoryIds) {
      const category = menu.categories.find((c) => c.id === id);
      if (!category) continue;
      const products = kioskGroup(box, id, menu.products);
      const known = out.find((a) => a.id === aisleId(id));
      if (known) {
        // Un botón puede recortar la categoría y otro no: se juntan los dos.
        known.products.push(...products.filter((p) => !known.products.includes(p)));
      } else {
        out.push({ id: aisleId(id), name: category.name, daily: false, products: [...products] });
      }
    }
  }
  return out.filter((a) => a.products.length > 0);
}

const aisleId = (categoryId: string) => `cat:${categoryId}`;
const plain = (s: string) => s.trim().toLocaleLowerCase("es");

/**
 * En qué parada empieza un botón de la portada. Si entre sus categorías hay una
 * que se llama igual («Combos» dentro de «Combos»), en esa; si no, la primera.
 */
export function aisleOfBox(box: KioskCategory, aisles: KioskAisle[]): KioskAisle | undefined {
  if (box.useDaily || box.categoryIds.length === 0) return aisles.find((a) => a.id === box.id);
  const mine = aisles.filter((a) => box.categoryIds.some((id) => a.id === aisleId(id)));
  return mine.find((a) => plain(a.name) === plain(box.name)) ?? mine[0];
}

/* ------------------------------------------------------------------
   Precios: la misma cuenta de `cart.ts`, medida por medida
------------------------------------------------------------------ */

export type KioskPrice = {
  size: Size;
  price: number;
  list: number;
  discount: Discount | null;
  /** Va al precio del día. No quiere decir que sea más barato (ver `badOffers`). */
  daily: boolean;
};

/** Lo que cuesta una bebida en cada medida. Con `daily`, el precio del día manda donde lo haya. */
export function kioskPrices(product: Product, site: SiteContent, daily: boolean): KioskPrice[] {
  return sizesFor(product, site).map((size) => {
    const today = daily ? dayPrice(product, site.dailyOffer[product.id], size.id, site) : null;
    if (today !== null) {
      return { size, price: today, list: priceOf(product, size.id, site), discount: null, daily: true };
    }
    return { size, ...salePrice(product, size.id, site), daily: false };
  });
}

/**
 * Las bebidas del día que de verdad salen más baratas hoy. Sólo ésas se
 * recomiendan y llevan su precio del día en todo el quiosco: anunciar como
 * oferta algo que cuesta más que siempre sería engañar.
 */
export function goodDaily(site: SiteContent): Set<string> {
  const bad = new Set(badOffers(site).map((b) => b.id));
  return new Set(
    site.dailyIds.filter((id) => {
      const product = site.products.find((p) => p.id === id);
      return product && !bad.has(id) && dayDeal(product, site.dailyOffer[id], site) !== null;
    }),
  );
}

export type KioskDeal = { product: Product; daily: boolean; best: KioskPrice };

/** Lo rebajado que se puede pedir en el quiosco: primero lo del día, luego el mayor descuento. */
export function kioskDeals(site: SiteContent): KioskDeal[] {
  const good = goodDaily(site);
  const all = [...new Set(kioskAisles(site).flatMap((a) => a.products))];
  return all
    .flatMap((product) => {
      if (product.soldOut) return [];
      const daily = good.has(product.id);
      const cheaper = kioskPrices(product, site, daily).filter((x) => x.price < x.list);
      if (cheaper.length === 0) return [];
      return [{ product, daily, best: cheaper.reduce((a, b) => (b.price < a.price ? b : a)) }];
    })
    .sort(
      (a, b) =>
        Number(b.daily) - Number(a.daily) ||
        (b.best.discount?.percent ?? 0) - (a.best.discount?.percent ?? 0),
    );
}

/** Una bebida lista para el carrito. El precio final lo vuelve a sacar `repriceLines`. */
export const kioskLine = (product: Product, at: KioskPrice, options: LineOptions, qty = 1) => ({
  productId: product.id,
  name: product.name,
  color: product.color,
  basePrice: at.price,
  listPrice: at.price < at.list ? at.list : undefined,
  keySuffix: at.daily ? "dia" : undefined,
  options: { ...options, size: at.size.id },
  qty,
  quiet: true,
});

/** ¿Esta línea se pidió al precio del día? */
export const isDailyLine = (line: Pick<CartLine, "keySuffix">) => line.keySuffix === "dia";
