/**
 * Descuentos de porcentaje que el equipo crea en /equipo → Descuentos.
 *
 * Un descuento es una pieza aparte de los productos: se crea una vez («15 % en
 * lo de mango») y se le marcan las bebidas que quieran, así que el mismo sirve
 * para varias y se prende o se apaga sin tocar ningún precio.
 *
 * Sin nada de servidor: lo usan la tienda para enseñar el precio y el cobro
 * para calcularlo. Es la misma cuenta en los dos lados.
 */

export type Discount = {
  id: string;
  name: string;
  /** Entero, de `PERCENT.min` a `PERCENT.max`. */
  percent: number;
  /** ¿Rebaja también los adicionales que se le pongan a la bebida? */
  withExtras: boolean;
  productIds: string[];
  /** En qué tamaños del vaso rebaja. Vacío: en todos, también los que se creen. */
  sizeIds: string[];
  active: boolean;
};

export const PERCENT = { min: 1, max: 90 } as const;
export const DISCOUNT_NAME_MAX = 40;

/** Los pesos se cobran en monedas de 50. */
const COIN = 50;

/**
 * Un precio con el descuento puesto.
 *
 * Se redondea hacia abajo a la moneda de $50: el cliente nunca recibe menos
 * descuento del anunciado, y no salen precios como $15.215.
 */
export function cut(price: number, percent: number) {
  const exact = (price * (100 - percent)) / 100;
  return Math.floor(exact / COIN) * COIN || Math.round(exact);
}

/**
 * El descuento que le toca a una bebida en un tamaño, o null.
 *
 * No se suman: si está en varios prendidos gana el de mayor porcentaje, y a
 * igual porcentaje el que también cubre los adicionales.
 */
export function discountFor(
  productId: string,
  sizeId: string,
  discounts: Discount[],
): Discount | null {
  let best: Discount | null = null;
  for (const d of discounts) {
    if (!d.active || !d.productIds.includes(productId)) continue;
    // `?.`: el contenido en caché de antes de este cambio no trae la lista.
    if (d.sizeIds?.length && !d.sizeIds.includes(sizeId)) continue;
    if (
      !best ||
      d.percent > best.percent ||
      (d.percent === best.percent && d.withExtras && !best.withExtras)
    ) {
      best = d;
    }
  }
  return best;
}

/** Cómo se lee en la etiqueta de una tarjeta. */
export const percentLabel = (d: Pick<Discount, "percent">) => `−${d.percent} %`;

/** Cómo queda escrito en el carrito y en el ticket de la barra. */
export const discountLabel = (d: Pick<Discount, "name" | "percent">) =>
  `${d.name} ${percentLabel(d)}`.trim();
