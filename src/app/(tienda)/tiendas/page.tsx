import type { Metadata } from "next";
import PageHeader from "@/components/PageHeader";
import Stores from "@/components/Stores";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Tiendas BLEND en Armenia, Quindío: direcciones y horarios",
  description:
    "Dónde encontrar BLEND en Armenia, Quindío: mapa, dirección, horario, teléfono y cómo llegar a cada sede. Pide en línea y recoge en tienda.",
  path: "/tiendas",
});

export default function TiendasPage() {
  return (
    <>
      <PageHeader section="stores" tone="ube" />
      <Stores />
    </>
  );
}
