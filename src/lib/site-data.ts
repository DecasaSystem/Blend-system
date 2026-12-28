import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { eq } from "drizzle-orm";
import { loadSiteContent } from "@/actions/content";
import { db } from "@/db";
import { siteContent, SITE_ROW_ID } from "@/db/schema";
import { readDiscounts } from "./discounts-db";
import { defaultSite, normalizeSite, SITE_TAG, type SiteContent } from "./site";

/**
 * El contenido publicado, para pintar páginas.
 *
 * Antes cada página lo leía de la base dos veces (el marco y la página) en
 * cada visita, y nadie veía nada hasta que la base contestaba. Ahora se guarda
 * y se comparte entre visitas; al publicar desde /equipo se tira en el acto
 * (`updateTag` en `saveSiteContent`), así que un cambio se ve igual de rápido
 * que antes. El minuto de vida es sólo la red de seguridad, por si alguien
 * toca la base a mano.
 *
 * Para cobrar no se usa esto: `create-order` y el asistente siguen leyendo la
 * base directamente con `loadSiteContent`.
 */
const readRow = unstable_cache(
  async () => {
    const [row] = await db
      .select({ data: siteContent.data })
      .from(siteContent)
      .where(eq(siteContent.id, SITE_ROW_ID))
      .limit(1);
    return { data: row?.data ?? null, discounts: await readDiscounts() };
  },
  ["site-content-2"],
  { tags: [SITE_TAG], revalidate: 60 },
);

/** `cache`: dentro de una misma visita, el marco y la página comparten el resultado. */
export const publishedSite = cache(async (): Promise<SiteContent> => {
  try {
    const { data, discounts } = await readRow();
    const site = data ? normalizeSite({ ...defaultSite(), ...data }) : defaultSite();
    return { ...site, discounts };
  } catch {
    // Un fallo no se guarda. La lectura directa ya sabe caer a los valores de fábrica.
    return loadSiteContent();
  }
});
