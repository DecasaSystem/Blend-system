import { defaultSite, type SiteContent } from "./site";

/**
 * Lo que se revisa antes de publicar el contenido de la tienda.
 *
 * El editor ya impide escribir un precio negativo, pero eso corre en el
 * navegador: quien llame a la acción directamente se lo salta, y con el
 * contenido publicado se cobra. Un topping a −$20.000 sería un descuento para
 * todo el mundo. Aquí se rechaza con un mensaje, no se arregla en silencio:
 * cambiar un precio sin avisar sería otro error.
 */

const MAX_MONEY = 99_999_999;
/** El límite del cuerpo de una acción es 1 MB; esto deja margen. */
const MAX_BYTES = 950_000;

const isMoney = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= MAX_MONEY;

/** Un precio que puede faltar: sin precio es «no se vende», no un error. */
const isOptionalMoney = (v: unknown) => v === undefined || v === null || isMoney(v);

const kind = (v: unknown) => (Array.isArray(v) ? "lista" : v === null ? "nulo" : typeof v);

const SAFE_LINK = /^(#|\/(?![/\\])|https?:\/\/|mailto:|tel:)/i;

/** El primer problema del contenido, en palabras del equipo, o null si está bien. */
export function siteProblem(data: unknown): string | null {
  if (kind(data) !== "object") return "El contenido llegó vacío o dañado. Recarga e inténtalo de nuevo.";
  const site = data as SiteContent;

  // La misma forma que el contenido de fábrica: una lista donde va una lista.
  const base = defaultSite() as Record<string, unknown>;
  for (const [key, value] of Object.entries(site)) {
    // Un campo de una versión anterior: no se usa, no estorba.
    if (!(key in base)) continue;
    if (kind(value) !== kind(base[key])) return `La parte «${key}» llegó dañada. Recarga e inténtalo de nuevo.`;
    const ofObjects = Array.isArray(value) && kind((base[key] as unknown[])[0]) === "object";
    if (ofObjects && (value as unknown[]).some((v) => kind(v) !== "object")) {
      return `La parte «${key}» llegó dañada. Recarga e inténtalo de nuevo.`;
    }
  }
  if (JSON.stringify(site).length > MAX_BYTES) return "El contenido pesa demasiado. Sube las fotos en vez de pegarlas.";

  const prices = (v: unknown, where: string) => {
    if (v === undefined || v === null) return null;
    if (kind(v) !== "object") return `Revisa los precios de ${where}.`;
    return Object.values(v as object).every(isOptionalMoney) ? null : `Revisa los precios de ${where}: no pueden ser negativos.`;
  };

  for (const c of site.categories ?? []) {
    const bad = prices(c.prices, `la categoría «${c.name}»`);
    if (bad) return bad;
  }
  for (const p of site.products ?? []) {
    const bad = prices(p.prices, `«${p.name}»`);
    if (bad) return bad;
    if (!isOptionalMoney(p.price)) return `Revisa el precio de «${p.name}»: no puede ser negativo.`;
  }
  for (const t of site.toppings ?? []) {
    if (!isMoney(t.price)) return `Revisa el precio del adicional «${t.name}»: no puede ser negativo.`;
  }
  for (const t of site.sides ?? []) {
    if (!isMoney(t.price)) return `Revisa el precio del extra «${t.name}»: no puede ser negativo.`;
  }
  for (const [id, o] of Object.entries(site.dailyOffer ?? {})) {
    const name = site.products?.find((p) => p.id === id)?.name ?? id;
    if (!isMoney(o?.price)) return `Revisa el precio del día de «${name}»: no puede ser negativo.`;
    const bad = prices(o.prices, `la oferta del día de «${name}»`);
    if (bad) return bad;
  }
  if (site.pricing) {
    const { delivery, builder } = site.pricing;
    if (!isMoney(delivery?.fee) || !isMoney(delivery?.freeFrom)) {
      return "Revisa el precio del domicilio: no puede ser negativo.";
    }
    if (!isMoney(builder?.base) || !isMoney(builder?.perExtra)) {
      return "Revisa los precios de «Arma tu blend»: no pueden ser negativos.";
    }
    const bad = prices(builder.prices, "«Arma tu blend»");
    if (bad) return bad;
  }
  for (const s of site.slides ?? []) {
    const href = s.cta?.href;
    if (href && !SAFE_LINK.test(href)) {
      return `El botón de «${s.title}» lleva a un enlace que no es válido. Usa una sección (#menu) o una dirección https://.`;
    }
  }
  return null;
}
