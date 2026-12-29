import type { MetadataRoute } from "next";
import { siteOrigin } from "@/lib/seo";

/**
 * sitemap.xml: sólo lo indexable.
 *
 * Las páginas de la tienda y las legales; las demás rutas son compra, cuentas, equipo
 * o quiosco, y van con noindex en vez de aquí.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteOrigin();
  return [
    {
      url: `${base}/`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${base}/menu`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${base}/tiendas`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${base}/contacto`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    ...["privacidad", "terminos"].map((page) => ({
      url: `${base}/${page}`,
      changeFrequency: "yearly" as const,
      priority: 0.2,
    })),
  ];
}
