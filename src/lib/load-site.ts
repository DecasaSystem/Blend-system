import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { siteContent, SITE_ROW_ID } from "@/db/schema";
import { readDiscounts } from "@/lib/discounts-db";
import { defaultSite, normalizeSite, type SiteContent } from "@/lib/site";

/**
 * El contenido publicado, para cobrar.
 *
 * `loadSiteContent` cae a los valores de fábrica si la base no responde, para
 * que la tienda siga en pie. Para pintar está bien; para cobrar no: un
 * tropiezo de la base habría cobrado con los precios de ejemplo del código.
 * Aquí, si no se puede leer, se lanza y no hay pedido.
 */
export async function loadSiteForCheckout(): Promise<SiteContent> {
  const read = () =>
    Promise.all([
      db
        .select({ data: siteContent.data })
        .from(siteContent)
        .where(eq(siteContent.id, SITE_ROW_ID))
        .limit(1),
      readDiscounts(),
    ]);
  let found;
  try {
    found = await read();
  } catch {
    // La primera conexión tras un arranque en frío a veces falla.
    await new Promise((r) => setTimeout(r, 500));
    found = await read();
  }
  const [[row], discounts] = found;
  const base = defaultSite();
  return { ...(row ? normalizeSite({ ...base, ...row.data }) : base), discounts };
}
