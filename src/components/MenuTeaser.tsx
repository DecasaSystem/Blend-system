"use client";

import { useRef } from "react";
import Link from "next/link";
import ProductCard from "./ProductCard";
import SectionHead from "./SectionHead";
import { useSite } from "./SiteProvider";
import { useStamp } from "./useStamp";
import { menuSample } from "@/lib/recommended";
import { categoryHref } from "@/lib/routes";

/** Cuántas caben: dos filas de cuatro en PC grande; dos o tres filas en el resto. */
const SHOWN = 8;

/**
 * La muestra del menú en la portada: por dónde empezar y ocho bebidas que ya
 * se pueden agregar. El menú entero, con buscador, está en /menu.
 */
export default function MenuTeaser() {
  const { sections, categories, products, dailyIds } = useSite();
  const grid = useRef<HTMLDivElement>(null);
  useStamp(grid);

  const list = menuSample(products, dailyIds, SHOWN);
  if (list.length === 0) return null;

  return (
    <section id="menu" className="relative scroll-mt-[-2.5rem] bg-paper py-16 lg:py-24">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10">
        <SectionHead copy={sections.menu} tone="#4E9B34" />

        {/* En el teléfono se deslizan; en PC caben todas en dos filas. */}
        <nav
          aria-label="Categorías del menú"
          className="rail -mx-4 mt-8 px-4 sm:mx-0 sm:flex-wrap sm:px-0"
        >
          {categories
            .filter((c) => products.some((p) => p.category === c.id))
            .map((c) => (
              <Link
                key={c.id}
                href={categoryHref(c.id)}
                className="chip flex min-h-11 items-center rounded-full border-[1.5px] border-ink/20 bg-white px-4 font-medium text-ink/80"
              >
                <span className="inline-block first-letter:uppercase">{c.name}</span>
              </Link>
            ))}
        </nav>

        <div
          ref={grid}
          className="mt-6 grid grid-cols-1 gap-4 min-[360px]:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4"
        >
          {list.map((p, i) => (
            // Seis en pantallas de 2 o 3 columnas: filas completas y menos que bajar.
            <ProductCard key={p.id} p={p} className={i >= 6 ? "max-xl:hidden" : ""} />
          ))}
        </div>

        <div className="mt-10 flex justify-center">
          <Link href="/menu" className="btn btn-mango btn-lg w-full sm:w-auto">
            Ver el menú completo ({products.length})
          </Link>
        </div>
      </div>
    </section>
  );
}
