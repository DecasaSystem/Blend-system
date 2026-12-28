"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { sectionHref } from "@/lib/routes";

/**
 * Enlaces de cuando todo era una página: `/#tiendas` y `/#contacto` ya no
 * existen aquí, así que se llevan a su página. `/#menu` no: la portada sigue
 * teniendo su muestra del menú con esa ancla.
 */
export default function MovedSections() {
  const router = useRouter();
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id === "tiendas" || id === "contacto") router.replace(sectionHref(id));
  }, [router]);
  return null;
}
