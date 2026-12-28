import type { Metadata } from "next";
import Contact from "@/components/Contact";
import PageHeader from "@/components/PageHeader";
import SeoJsonLd from "@/components/SeoJsonLd";
import { publishedSite } from "@/lib/site-data";
import { faqJsonLd, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Contacto y preguntas frecuentes — BLEND Armenia",
  description:
    "Escríbele a BLEND: pedidos grandes, eventos, trabajo o cualquier duda. Teléfono, correo, Instagram y respuestas a las preguntas más comunes.",
  path: "/contacto",
});

export default async function ContactoPage() {
  const site = await publishedSite();

  return (
    <>
      <SeoJsonLd data={[faqJsonLd(site)]} />
      <PageHeader section="contact" tone="mango" />
      <Contact />
    </>
  );
}
