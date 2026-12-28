import type { Product } from "./content";

/**
 * Recomendados: lo que el equipo marcó como «Más pedido», luego lo nuevo y lo
 * del día. Nunca algo agotado.
 */
export function recommendedProducts(products: Product[], dailyIds: string[]): Product[] {
  const rank = (p: Product) =>
    p.badge === "Más pedido" ? 0 : p.badge === "Nuevo" ? 1 : dailyIds.includes(p.id) ? 2 : 3;
  return products
    .filter((p) => !p.soldOut && rank(p) < 3)
    .sort((x, y) => rank(x) - rank(y));
}

/**
 * La muestra del menú para la portada: los recomendados y, si no alcanzan, uno
 * de cada categoría por turnos para que se vea la variedad.
 */
export function menuSample(products: Product[], dailyIds: string[], size: number): Product[] {
  const out = recommendedProducts(products, dailyIds).slice(0, size);
  const rest = new Map<string, Product[]>();
  for (const p of products) {
    if (p.soldOut || out.includes(p)) continue;
    rest.set(p.category, [...(rest.get(p.category) ?? []), p]);
  }
  while (out.length < size && rest.size > 0) {
    for (const [cat, list] of rest) {
      const next = list.shift();
      if (next && out.length < size) out.push(next);
      if (list.length === 0) rest.delete(cat);
    }
  }
  return out;
}
