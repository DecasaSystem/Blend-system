import type { Product, BuilderConfig, Category, Pricing, Size } from "./content";
import type { SiteContent, Topping } from "./site";
import { cut, discountFor, discountLabel, type Discount } from "./discounts";

/**
 * Modelo del pedido. Un solo lugar calcula precios y arma la etiqueta que
 * verá la barra, para que el carrito, el checkout y la vista de equipo digan
 * exactamente lo mismo.
 *
 * Los tamaños, el domicilio y los toppings los edita el equipo, así que ninguna
 * de estas funciones lleva precios dentro: todos entran por parámetro desde el
 * contenido publicado.
 */

export const money = (n: number) =>
  n.toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });

export const SWEETNESS = [
  { id: "sin", label: "Sin miel" },
  { id: "normal", label: "Como va" },
  { id: "extra", label: "Extra dulce" },
] as const;

/** El id del tamaño elegido. Es texto libre porque el equipo crea los tamaños. */
export type SizeId = string;
export type SweetId = (typeof SWEETNESS)[number]["id"];

export type LineOptions = {
  size: SizeId;
  base: string;
  sweet: SweetId;
  extras: string[];
  note: string;
};

export type CartLine = {
  key: string;
  productId: string;
  name: string;
  color: string;
  /** Precio unitario ya con tamaño y toppings. */
  unitPrice: number;
  /** Precio del producto antes de opciones. Con oferta del día, el rebajado. */
  basePrice: number;
  /** Precio de lista, solo para tachar cuando hay oferta o descuento. */
  listPrice?: number;
  qty: number;
  /**
   * Opciones de la bebida. En un blend armado a mano cuentan el tamaño, la
   * base, los adicionales y la nota; el dulzor no.
   */
  options?: LineOptions;
  /** Base y luego ingredientes elegidos en "Arma tu blend". */
  custom?: string[];
  /** «Precio del día» o el nombre del descuento: por qué cuesta menos. */
  offerLabel?: string;
  /** Tope de unidades cuando queda poco inventario. */
  maxQty?: number;
  /** Se guarda para poder reconstruir la clave al editar la línea. */
  keySuffix?: string;
};

export type DeliveryMode = "envio" | "recoger";

export const MAX_QTY = 20;

/** Líneas distintas en un pedido. Nadie pide más; sin tope se podía mandar un pedido infinito. */
export const MAX_LINES = 40;

/** `productId` de un adicional que se pide suelto; cuál es va en `keySuffix`. */
export const LOOSE_TOPPING = "topping";

export const defaultOptions = (base: string, size: string): LineOptions => ({
  size,
  base,
  sweet: "normal",
  extras: [],
  note: "",
});

/** Los toppings los edita el equipo, así que el precio siempre viene de fuera. */
export function toppingPrice(name: string, toppings: Topping[]) {
  return toppings.find((t) => t.name === name)?.price ?? 0;
}

/*
 * Precios por tamaño.
 *
 * El vaso no cuesta: es sólo un tamaño (12 oz, 16 oz…) que comparte todo el
 * menú. Lo que cuesta es la bebida en ese tamaño, y normalmente lo decide su
 * categoría: todas las limonadas de 12 oz valen lo mismo, y una granola de
 * 12 oz vale otra cosa. Por eso el precio se busca en este orden:
 *
 *   1. La bebida, si tiene «precio propio» (`ownPrices`): una excepción a su
 *      categoría.
 *   2. Su categoría, si tiene precios: manda en todos los tamaños, y uno que
 *      deje vacío no se vende en esa categoría.
 *   3. La bebida, aunque no tenga la marca, sólo si su categoría no tiene
 *      ningún precio: así estaban todos antes de que existieran los de
 *      categoría, y siguen valiendo hasta que el equipo los ponga.
 *
 * Si no hay precio en ninguno, esa bebida no se vende en ese tamaño: no se
 * ofrece en la ficha y el servidor no lo cobra. Antes se inventaba con un
 * «recargo» del vaso, y eso podía cobrar un precio que nadie decidió.
 */

/** Lo que hace falta para poner precio: los tamaños y las categorías publicadas. */
export type PriceCtx = { sizes: Size[]; categories: Category[] };

type Priced = {
  category: string;
  prices?: Record<string, number>;
  price?: number;
  ownPrices?: boolean;
};

const isPrice = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** El precio de una bebida en un tamaño, o null si no se vende en ese tamaño. */
export function sizePrice(product: Priced, sizeId: string | undefined, ctx: PriceCtx): number | null {
  if (!sizeId || !ctx.sizes.some((s) => s.id === sizeId)) return null;
  const own = product.prices?.[sizeId];
  if (product.ownPrices) return isPrice(own) ? own : null;
  // Si la categoría tiene precios, manda en todos los tamaños: uno vacío es
  // uno que esa categoría no vende, no un hueco para colar el precio viejo.
  const cat = ctx.categories.find((c) => c.id === product.category)?.prices;
  if (cat && Object.values(cat).some(isPrice)) {
    const v = cat[sizeId];
    return isPrice(v) ? v : null;
  }
  if (isPrice(own)) return own;
  // Bebidas de antes de los precios por tamaño: un precio único, sólo en el primer vaso.
  if (!product.prices && isPrice(product.price) && sizeId === ctx.sizes[0]?.id) return product.price;
  return null;
}

/** Los tamaños en que se vende una bebida, en el orden del equipo. */
export function sizesFor(product: Priced, ctx: PriceCtx): Size[] {
  return ctx.sizes.filter((s) => sizePrice(product, s.id, ctx) !== null);
}

/** El tamaño que viene marcado al pedir: el primero en que se vende. */
export function firstSizeId(product: Priced, ctx: PriceCtx): string {
  return sizesFor(product, ctx)[0]?.id ?? "";
}

/**
 * Lo que cuesta una bebida en un tamaño. Si no se vende en ese, el del
 * primer tamaño en que sí: para pintar algo razonable mientras se elige.
 * Para cobrar, el servidor usa `sizePrice` y rechaza el tamaño sin precio.
 */
export function priceOf(product: Priced, sizeId: string | undefined, ctx: PriceCtx): number {
  return sizePrice(product, sizeId, ctx) ?? sizePrice(product, firstSizeId(product, ctx), ctx) ?? 0;
}

/** El precio con el que se anuncia en el menú: el del tamaño más barato. */
export function fromPrice(product: Priced, ctx: PriceCtx): number {
  const all = sizesFor(product, ctx).map((s) => sizePrice(product, s.id, ctx) as number);
  return all.length > 0 ? Math.min(...all) : 0;
}

/* ------------------------------------------------------------------
   Descuentos: la cuenta que ven la tienda, el quiosco y el asistente, y la
   que cobra el servidor.
------------------------------------------------------------------ */

/** Lo que hace falta para vender: los precios y los descuentos prendidos. */
export type SellCtx = PriceCtx & { discounts: Discount[] };

export type Sale = {
  /** Lo que se cobra por la bebida, sin adicionales. */
  price: number;
  /** Lo que costaría sin descuento. Igual a `price` si no tiene. */
  list: number;
  discount: Discount | null;
};

/**
 * El precio de venta de una bebida en un tamaño, con el descuento que tenga ahí:
 * el mismo producto puede estar rebajado en 16 oz y en 12 oz no.
 */
export function salePrice(
  product: Priced & { id: string },
  sizeId: string | undefined,
  ctx: SellCtx,
): Sale {
  const size = sizePrice(product, sizeId, ctx) === null ? firstSizeId(product, ctx) : sizeId!;
  const list = priceOf(product, size, ctx);
  const discount = discountFor(product.id, size, ctx.discounts);
  return { price: discount ? cut(list, discount.percent) : list, list, discount };
}

/** Lo mismo para el precio «desde» que anuncian las tarjetas: el tamaño que menos cuesta. */
export function saleFrom(product: Priced & { id: string }, ctx: SellCtx): Sale {
  const all = sizesFor(product, ctx).map((s) => salePrice(product, s.id, ctx));
  return all.reduce((best, x) => (x.price < best.price ? x : best), all[0] ?? NO_SALE);
}
const NO_SALE: Sale = { price: 0, list: 0, discount: null };

/**
 * El descuento con el que se anuncia una bebida y en qué tamaños lo tiene. Si
 * en cada tamaño manda uno distinto, el de mayor porcentaje.
 */
export function productDiscount(product: Priced & { id: string }, ctx: SellCtx) {
  const sold = sizesFor(product, ctx);
  const each = sold.map((size) => ({ size, discount: discountFor(product.id, size.id, ctx.discounts) }));
  const discount = each.reduce<Discount | null>(
    (best, x) => (x.discount && (!best || x.discount.percent > best.percent) ? x.discount : best),
    null,
  );
  if (!discount) return null;
  const sizes = each.filter((x) => x.discount?.id === discount.id).map((x) => x.size);
  return { discount, sizes, partial: sizes.length < sold.length };
}

/** «12 oz», «12 oz y 16 oz», «12 oz, 16 oz y 22 oz». */
export const sizeNames = (sizes: Pick<Size, "volume" | "label">[]) =>
  sizes
    .map((s) => s.volume || s.label)
    .join(", ")
    .replace(/, ([^,]*)$/, " y $1");

/** Lo que cuesta un adicional puesto en esa bebida. */
export const extraPrice = (price: number, discount: Discount | null) =>
  discount?.withExtras ? cut(price, discount.percent) : price;

/** Los adicionales con el precio que tienen en esa bebida. */
export const extrasFor = (toppings: Topping[], discount: Discount | null): Topping[] =>
  discount?.withExtras
    ? toppings.map((t) => ({ ...t, price: extraPrice(t.price, discount) }))
    : toppings;

/** Lo que valdría una unidad de la línea sin oferta ni descuento. */
export function fullPrice(line: CartLine, toppings: Topping[]) {
  return line.listPrice === undefined
    ? line.unitPrice
    : unitPrice(line.listPrice, line.options, toppings);
}

/** Lo que se ahorra el pedido entero. Nunca negativo: una «oferta» mal puesta no ahorra. */
export const savings = (lines: CartLine[], toppings: Topping[]) =>
  lines.reduce((n, l) => n + l.qty * Math.max(0, fullPrice(l, toppings) - l.unitPrice), 0);

/**
 * Precio unitario.
 *
 * `basePrice` ya viene resuelto para el vaso elegido —lo hace `priceOf`—, así
 * que aquí sólo se suman los adicionales. Antes se sumaba también el recargo
 * del tamaño; ahora eso lo cobraría dos veces.
 */
export function unitPrice(
  basePrice: number,
  options: LineOptions | undefined,
  toppings: Topping[],
) {
  if (!options) return basePrice;
  return basePrice + options.extras.reduce((n, name) => n + toppingPrice(name, toppings), 0);
}

/** Una oferta del día, como la guarda el equipo. */
type Offer = { price: number; prices?: Record<string, number> };

/**
 * El precio del día de una bebida en un tamaño, o null si en ese no hay oferta
 * (y entonces va a su precio normal).
 *
 * Las ofertas de antes traían un solo precio, sin decir de qué vaso: era el del
 * primero, y los demás guardaban la diferencia de siempre. Siguen valiendo así
 * hasta que el equipo les ponga precio por tamaño.
 */
export function dayPrice(
  product: Priced,
  offer: Offer | null | undefined,
  sizeId: string | undefined,
  ctx: PriceCtx,
): number | null {
  const list = sizePrice(product, sizeId, ctx);
  if (!offer || list === null) return null;
  const price = offer.prices
    ? offer.prices[sizeId!]
    : offer.price > 0
      ? offer.price + list - priceOf(product, firstSizeId(product, ctx), ctx)
      : undefined;
  // Cero o menos no es un precio: con una oferta mal puesta y un segundo vaso
  // más barato que el primero, la resta podía dar negativo.
  return isPrice(price) && price > 0 ? price : null;
}

/** Los tamaños en oferta de una bebida del día, con lo que valen hoy y siempre. */
export function daySizes(product: Priced, offer: Offer | null | undefined, ctx: PriceCtx) {
  return sizesFor(product, ctx).flatMap((size) => {
    const price = dayPrice(product, offer, size.id, ctx);
    return price === null ? [] : [{ size, price, list: priceOf(product, size.id, ctx) }];
  });
}

/**
 * Lo que hace falta para vender una bebida a su precio del día, o null si hoy
 * no tiene. `first` es el tamaño con el que se anuncia y se agrega de un toque.
 * Lo usan la portada y el quiosco.
 */
export function dayDeal(product: Product, offer: (Offer & { left: number }) | undefined, ctx: PriceCtx) {
  const sizes = daySizes(product, offer, ctx);
  if (!offer || sizes.length === 0) return null;
  const first = sizes[0];
  return {
    sizes,
    first,
    left: offer.left,
    line: {
      basePrice: first.price,
      listPrice: first.list,
      offerLabel: "Precio del día",
      maxQty: offer.left,
      // Separa esta línea de la misma bebida a precio de lista.
      keySuffix: "dia",
    },
  };
}

/**
 * Las bebidas del día cuya «oferta» no baja el precio, y en qué tamaños. Pasa
 * al escribirla mal, y también al bajar el precio en el menú sin acordarse de
 * la oferta.
 */
export function badOffers(site: {
  sizes: Size[];
  categories: Category[];
  products: Product[];
  dailyIds: string[];
  dailyOffer: Record<string, Offer>;
  discounts: Discount[];
}) {
  return [...new Set(site.dailyIds)].flatMap((id) => {
    const product = site.products.find((p) => p.id === id);
    if (!product) return [];
    const sizes = daySizes(product, site.dailyOffer[id], site).flatMap(({ size, price }) => {
      // Con descuento prendido, lo que cuesta en el menú es menos que su lista.
      const normal = salePrice(product, size.id, site).price;
      return price >= normal ? [{ size, over: price - normal, normal }] : [];
    });
    return sizes.length > 0 ? [{ id, sizes }] : [];
  });
}

/**
 * Lo que cuesta un blend armado en un tamaño, con los ingredientes incluidos,
 * o null si no se arma en ese tamaño.
 *
 * Antes el blend no tenía tamaño: un precio único y la barra tenía que
 * adivinar el vaso. Ahora sigue la misma regla que el menú: el equipo pone
 * un precio por tamaño (`pricing.builder.prices`) y uno vacío es uno que no
 * se ofrece. Mientras no ponga ninguno, el precio de siempre (`base`) vale
 * sólo para el primer vaso: no se inventa el de los demás.
 */
export function builderSizePrice(
  sizeId: string | undefined,
  pricing: Pricing,
  sizes: Size[],
): number | null {
  if (!sizeId || !sizes.some((s) => s.id === sizeId)) return null;
  const prices = pricing.builder.prices;
  if (prices && Object.values(prices).some(isPrice)) {
    const v = prices[sizeId];
    return isPrice(v) ? v : null;
  }
  return sizeId === sizes[0]?.id && isPrice(pricing.builder.base) ? pricing.builder.base : null;
}

/** Los tamaños en que se puede armar un blend, en el orden del equipo. */
export function builderSizes(pricing: Pricing, sizes: Size[]): Size[] {
  return sizes.filter((s) => builderSizePrice(s.id, pricing, sizes) !== null);
}

/**
 * Precio de un blend armado a mano, antes de adicionales: el precio del vaso
 * (`start`, de `builderSizePrice`) cubre `included` ingredientes y cada uno
 * de más suma el recargo. Sin `start`, el precio base de siempre.
 */
export function builderPrice(
  ingredients: number,
  pricing: Pricing,
  rules: BuilderConfig,
  start = pricing.builder.base,
) {
  return start + Math.max(0, ingredients - rules.included) * pricing.builder.perExtra;
}

/** Opciones de un blend armado: tamaño, base y lo que se cobra aparte. Sin dulzor. */
export const builderOptions = (
  base: string,
  extras: string[],
  note = "",
  size = "",
): LineOptions => ({
  size,
  base,
  sweet: "normal",
  extras,
  note,
});

/**
 * Identidad de la línea. Dos veces el mismo producto con las mismas opciones
 * se suman; con una coma distinta en las notas, son líneas separadas.
 */
export function lineKey(productId: string, options?: LineOptions, suffix = "") {
  if (!options) return `${productId}${suffix ? `|${suffix}` : ""}`;
  const parts = [
    productId,
    options.size,
    options.base,
    options.sweet,
    [...options.extras].sort().join("+"),
    options.note.trim().toLowerCase(),
    suffix,
  ];
  return parts.join("|");
}

/**
 * Lo que lee la barra en el ticket.
 *
 * `sizes` es opcional a propósito: un pedido de hace un mes puede llevar un
 * tamaño que el equipo ya borró. Entonces se escribe el id tal cual en vez de
 * perder el dato.
 */
export function describe(line: CartLine, sizes: Size[] = []): string {
  const o = line.options;
  // Blend armado: el vaso primero, la receta junta y los adicionales después.
  if (line.custom) {
    const size = o?.size ? sizes.find((s) => s.id === o.size) : undefined;
    return [
      size ? `${size.label} ${size.volume}` : o?.size,
      line.custom.join(", "),
      ...(o?.extras ?? []),
      o?.note?.trim(),
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (!o) return "";
  const size = sizes.find((s) => s.id === o.size);
  const sweet = SWEETNESS.find((s) => s.id === o.sweet);
  return [
    size ? `${size.label} ${size.volume}` : o.size,
    o.base,
    o.sweet !== "normal" ? sweet?.label : null,
    ...o.extras,
    o.note.trim(),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Un color de verdad, o nada: un `url(…)` haría que la pantalla de la barra llame a otro sitio. */
const hexColor = (v: unknown) =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;

/** Lo que llega del navegador como texto de verdad: sin otros tipos, sin caracteres de control. */
export function plainText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max);
}

/**
 * Vuelve a armar las líneas del pedido contra el contenido publicado.
 *
 * Lo que llega del navegador es una intención de compra, no una factura: el
 * nombre, el color y el precio unitario que trae se descartan y se calculan de
 * nuevo aquí. Sin esto, cambiar `unitPrice` en el navegador antes de pagar
 * bastaría para llevarse el pedido por lo que uno quisiera.
 *
 * Cada línea se arma campo por campo, sin copiar la que llegó: lo que no se
 * reconoce no se guarda. Copiarla dejaba pasar un nombre que no era texto, y
 * ese pedido rompía el tablero de la barra entero.
 */
export function repriceLines(
  lines: CartLine[],
  site: SiteContent,
): { lines: CartLine[] } | { error: string } {
  const out: CartLine[] = [];
  if (lines.length > MAX_LINES) {
    return { error: `Un pedido lleva como mucho ${MAX_LINES} productos distintos. Escríbenos si es más grande.` };
  }
  /** Unidades del día ya pedidas en este mismo pedido, sumando todas sus líneas. */
  const offerUsed = new Map<string, number>();

  for (const line of lines) {
    if (!line || typeof line !== "object") return { error: "Hay un producto que no es válido." };
    // Tal cual llegan, que con ellas se encuentra la línea en el carrito del
    // navegador (`refreshLines`); al guardar el pedido se numeran de nuevo.
    const key = typeof line.key === "string" ? line.key.slice(0, 1000) : `l${out.length}`;
    const keySuffix = typeof line.keySuffix === "string" ? line.keySuffix.slice(0, 500) : undefined;
    const rawExtras = Array.isArray(line.options?.extras) ? line.options.extras : [];
    const askedExtras = [...new Set(rawExtras)];
    const qty = Math.floor(Number(line.qty));
    if (!Number.isFinite(qty) || qty < 1) return { error: "Hay una cantidad que no es válida." };

    // Blend armado a mano: no existe en el catálogo, se cotiza por ingredientes
    // con las reglas publicadas. Ni un ingrediente repetido ni uno de más
    // pasan: el navegador sólo puede pedir lo que la sección deja elegir.
    if (line.custom) {
      const [baseName, ...picked] = Array.isArray(line.custom) ? line.custom : [];
      const base = site.builderBases.find((b) => b.name === baseName);
      const known = picked.filter((n) => site.builderIngredients.some((i) => i.name === n));
      const repeated = new Set(picked).size !== picked.length;
      if (
        !base ||
        known.length === 0 ||
        known.length !== picked.length ||
        repeated ||
        picked.length > site.builder.max
      ) {
        return { error: "Uno de los blends que armaste ya no está disponible." };
      }
      // El vaso: el pedido. Un carrito guardado antes de que el blend tuviera
      // tamaño no trae ninguno y va en el primero en que se arma.
      const sizeId =
        String(line.options?.size ?? "") || builderSizes(site.pricing, site.sizes)[0]?.id;
      const start = builderSizePrice(sizeId, site.pricing, site.sizes);
      if (start === null) {
        return { error: "Tu blend ya no se arma en ese tamaño. Elígelo de nuevo." };
      }
      const price = builderPrice(known.length, site.pricing, site.builder, start);

      // Los adicionales sólo se cobran si el constructor los ofrece y siguen
      // existiendo; el dulzor no aplica y se deja neutro.
      const options = builderOptions(
        base.name,
        site.builder.toppings ? askedExtras.filter((n) => site.toppings.some((t) => t.name === n)) : [],
        plainText(line.options?.note, 140),
        sizeId,
      );

      out.push({
        key,
        productId: "custom",
        // El nombre es un juego del constructor («Mango Terco»): va el que vio
        // el cliente, pero sólo si es texto. El color, sólo si es un color.
        name: plainText(line.name, 60) || "Tu blend",
        color: hexColor(line.color) ?? base.color,
        keySuffix,
        custom: [base.name, ...known],
        options,
        unitPrice: unitPrice(price, options, site.toppings),
        basePrice: price,
        qty: Math.min(qty, MAX_QTY),
      });
      continue;
    }

    // Un adicional suelto, de «¿Le sumamos algo?» en el carrito: no es un
    // producto del menú, y buscarlo ahí dejaba sin poder pagar a quien lo sumó.
    if (line.productId === LOOSE_TOPPING) {
      const topping = site.toppings.find((t) => t.name === line.keySuffix);
      if (!topping) return { error: `«${plainText(line.name, 60)}» ya no está disponible.` };
      out.push({
        key,
        productId: LOOSE_TOPPING,
        name: topping.name,
        color: hexColor(line.color) ?? "#8FD14F",
        keySuffix,
        basePrice: topping.price,
        unitPrice: topping.price,
        qty: Math.min(qty, MAX_QTY),
      });
      continue;
    }

    // Todo lo que se vende vive en el catálogo: el quiosco sólo elige qué
    // mostrar, no crea productos aparte.
    const product = site.products.find((p) => p.id === line.productId);
    if (!product) return { error: `«${plainText(line.name, 60)}» ya no está en el menú.` };
    if (product.soldOut) return { error: `«${product.name}» se agotó.` };

    // La oferta del día sólo vale si sigue publicada y aún quedan unidades.
    const onOffer = line.keySuffix === "dia";
    const offer = site.dailyOffer[product.id];
    const offerValid = onOffer && site.dailyIds.includes(product.id) && offer && offer.left > 0;
    if (onOffer && !offerValid) return { error: `La oferta de «${product.name}» ya terminó.` };

    // Un topping o un tamaño que el equipo borró no puede seguir cobrándose.
    const options: LineOptions | undefined = line.options
      ? {
          size: String(line.options.size ?? ""),
          base: plainText(line.options.base, 60),
          sweet: SWEETNESS.find((s) => s.id === line.options?.sweet)?.id ?? "normal",
          extras: askedExtras.filter((n) => site.toppings.some((t) => t.name === n)),
          note: plainText(line.options.note, 140),
        }
      : undefined;

    // El precio sale del tamaño pedido, según la categoría o la bebida. Un
    // tamaño sin precio para esta bebida no se cobra con uno inventado.
    const lista = sizePrice(product, options?.size, site);
    if (lista === null) {
      return { error: `«${product.name}» ya no se vende en ese tamaño. Elígelo de nuevo.` };
    }
    // La oferta del día y el descuento no se suman: la del día ya es un precio
    // rebajado. Y sólo vale en los tamaños que la tienen; en otro, el normal.
    const today = offerValid ? dayPrice(product, offer, options?.size, site) : null;
    const { price, discount } =
      today !== null
        ? { price: today, discount: null }
        : salePrice(product, options?.size, site);

    // El tope es por bebida y no por línea: partir el pedido en varias líneas
    // con notas distintas no da más unidades a precio rebajado. Las medidas
    // que van a precio normal no gastan de esas.
    const used = offerUsed.get(product.id) ?? 0;
    const cap = Math.min(today !== null ? offer.left - used : MAX_QTY, MAX_QTY);
    if (cap < 1) {
      return { error: `Sólo quedan ${offer.left} de «${product.name}» al precio del día.` };
    }
    const units = Math.min(qty, cap);
    if (today !== null) offerUsed.set(product.id, used + units);

    out.push({
      key,
      productId: product.id,
      name: product.name,
      color: product.color,
      options,
      basePrice: price,
      listPrice: today !== null || discount ? lista : undefined,
      offerLabel: today !== null ? "Precio del día" : discount ? discountLabel(discount) : undefined,
      maxQty: today !== null ? offer.left : undefined,
      keySuffix,
      unitPrice: unitPrice(price, options, extrasFor(site.toppings, discount)),
      qty: units,
    });
  }

  return { lines: out };
}

/**
 * El carrito con los precios de ahora mismo.
 *
 * Las líneas se guardan en el navegador y pueden tener días: si el equipo
 * prende o apaga un descuento, o cambia un precio, aquí se ponen al día con la
 * misma cuenta del cobro. Una que ya no se puede vender se deja como estaba: el
 * motivo lo dice el servidor al pagar.
 */
export function refreshLines(lines: CartLine[], site: SiteContent): CartLine[] {
  return lines.map((line) => {
    const res = repriceLines([line], site);
    return "error" in res ? line : res.lines[0];
  });
}

export function totals(lines: CartLine[], mode: DeliveryMode, pricing: Pricing) {
  const { fee, freeFrom } = pricing.delivery;
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const subtotal = lines.reduce((n, l) => n + l.qty * l.unitPrice, 0);
  const freeDelivery = subtotal >= freeFrom;
  const delivery = mode === "recoger" || subtotal === 0 || freeDelivery ? 0 : fee;
  const missingForFree = Math.max(0, freeFrom - subtotal);
  return { count, subtotal, delivery, total: subtotal + delivery, freeDelivery, missingForFree };
}
