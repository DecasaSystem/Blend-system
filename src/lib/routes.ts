/**
 * Dónde vive cada cosa de la tienda.
 *
 * Antes todo era la portada con anclas (`#menu`, `#tiendas`…). Ahora el menú,
 * las tiendas y el contacto tienen página propia, pero esos nombres de sección
 * siguen por todas partes: en los botones del carrusel que el equipo ya
 * publicó, en lo que contesta el asistente y en enlaces compartidos. Este
 * archivo es el único que los traduce.
 */

/** Las páginas de la tienda, de izquierda a derecha como en la barra. */
export const SHOP_PATHS = ["/", "/menu", "/tiendas", "/contacto"] as const;

/** ¿Está en la tienda? Ahí viven el carrito, la ficha de producto y el chat. */
export function isShopPath(pathname: string) {
  return (SHOP_PATHS as readonly string[]).includes(pathname);
}

/**
 * Secciones que ya no están en la portada y la página a la que pasaron.
 *
 * Un `Map` y no un objeto: hay una sección que se llama `constructor`, y todo
 * objeto ya trae una propiedad con ese nombre.
 */
const MOVED = new Map([
  ["menu", "/menu"],
  ["tiendas", "/tiendas"],
  ["contacto", "/contacto"],
]);

/** La página donde está una sección. */
export function sectionPath(id: string) {
  return MOVED.get(id) ?? "/";
}

/** El enlace completo a una sección: `menu` → `/menu`, `constructor` → `/#constructor`. */
export function sectionHref(id: string) {
  return MOVED.get(id) ?? (id === "top" ? "/" : `/#${id}`);
}

/** Un destino guardado (`#menu`, `/checkout`, `https://…`) como enlace que sí llega. */
export function resolveHref(href: string) {
  return href.startsWith("#") ? sectionHref(href.slice(1)) : href;
}

/** Filtro del menú que no es una categoría: todo lo que tiene descuento hoy. */
export const ON_SALE = "descuentos";

export function categoryHref(id: string) {
  return `/menu?cat=${encodeURIComponent(id)}`;
}
