import type { Metadata } from "next";
import MenuSection from "@/components/MenuSection";
import PageHeader from "@/components/PageHeader";
import SeoJsonLd from "@/components/SeoJsonLd";
import { publishedSite } from "@/lib/site-data";
import { menuJsonLd, pageMetadata, productsJsonLd } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Menú de batidos, jugos, matcha y açaí en Armenia — BLEND",
  description:
    "Todo el menú de BLEND con precios: batidos y smoothies de fruta congelada, jugos naturales, matcha, açaí bowls y crispetas en Armenia, Quindío. Elige, personaliza y pide en línea.",
  path: "/menu",
});

export default async function MenuPage() {
  const site = await publishedSite();

  return (
    <>
      <SeoJsonLd data={[menuJsonLd(site), productsJsonLd(site)]} />
      <PageHeader section="menu" tone="matcha" drinks />
      <MenuSection />
    </>
  );
}
