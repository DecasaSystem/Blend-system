import type { Metadata } from "next";
import Hero from "@/components/Hero";
import Discounts from "@/components/Discounts";
import DailyBlends from "@/components/DailyBlends";
import MenuTeaser from "@/components/MenuTeaser";
import BlendBuilder from "@/components/BlendBuilder";
import Process from "@/components/Process";
import Rewards from "@/components/Rewards";
import VisitUs from "@/components/VisitUs";
import InstallApp from "@/components/InstallApp";
import MovedSections from "@/components/MovedSections";
import SeoCopy from "@/components/SeoCopy";
import { publishedSite } from "@/lib/site-data";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "BLEND — Casa de batidos, matcha y açaí en Armenia",
  description:
    "Batidos, smoothies y jugos naturales de fruta congelada, matcha ceremonial de Uji, açaí bowls, cold brew y crispetas en Armenia, Quindío. Sedes Norte y Centro. Pide en línea, recoge en 25 minutos o recibe a domicilio.",
  path: "/",
});

/** La portada: los descuentos, lo de hoy, una muestra del menú y «Arma tu blend». */
export default async function Home() {
  const site = await publishedSite();

  return (
    <>
      <MovedSections />
      <Hero />
      <Discounts />
      <DailyBlends />
      <MenuTeaser />
      <BlendBuilder />
      <Process />
      <Rewards />
      <VisitUs />
      <InstallApp />
      <SeoCopy site={site} />
    </>
  );
}
