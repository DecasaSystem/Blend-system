"use client";

import { useRef } from "react";
import Link from "next/link";
import ProductCard from "./ProductCard";
import { useSite } from "./SiteProvider";
import { useStamp } from "./useStamp";
import { sizesFor, productDiscount, sizeNames } from "@/lib/cart";
import type { Discount } from "@/lib/discounts";
import type { Product } from "@/lib/content";
import { categoryHref, ON_SALE } from "@/lib/routes";

/**
 * Cuántas bebidas enseña cada descuento: en el teléfono se deslizan de lado, en
 * PC van en una fila. El resto está en el menú, ya filtrado.
 */
const SHOWN = 6;
const SHOWN_PC = 3;

const TONES = [
  { bg: "#FF6A1A", ink: "#7B3FF2" },
  { bg: "#8FD14F", ink: "#FF6A1A" },
  { bg: "#FFD166", ink: "#7B3FF2" },
];

/**
 * Los descuentos prendidos, en la portada. Cada uno es un cartel de tinta
 * plana con su porcentaje y, al lado, las bebidas a las que les toca, listas
 * para agregar. Sin descuentos prendidos, no hay sección.
 */
export default function Discounts() {
  const site = useSite();
  const groups = site.discounts
    .map((discount) => ({
      discount,
      // Sólo donde este es el que se cobra: una bebida en dos descuentos no se
      // anuncia con el que no le toca.
      products: site.products.filter(
        (p) =>
          !p.soldOut &&
          sizesFor(p, site).length > 0 &&
          productDiscount(p, site)?.discount.id === discount.id,
      ),
    }))
    .filter((g) => g.products.length > 0);

  if (groups.length === 0) return null;

  return (
    <section id="descuentos" aria-label="Descuentos" className="bg-paper py-10 lg:py-14">
      <div className="mx-auto grid max-w-[1400px] gap-10 px-4 sm:px-6 lg:px-10">
        {groups.map((g, i) => (
          <Group key={g.discount.id} {...g} tone={TONES[i % TONES.length]} />
        ))}
      </div>
    </section>
  );
}

function Group({
  discount,
  products,
  tone,
}: {
  discount: Discount;
  products: Product[];
  tone: (typeof TONES)[number];
}) {
  const row = useRef<HTMLDivElement>(null);
  useStamp(row);
  const n = products.length;
  const only = useSite().sizes.filter((s) => discount.sizeIds?.includes(s.id));

  return (
    <article className="grid gap-5 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:gap-6">
      <div
        className="relative flex flex-col overflow-hidden rounded-[26px] border-[1.5px] border-ink p-5 text-ink sm:p-6"
        style={{ background: tone.bg }}
      >
        {/* La cifra impresa dos veces y corrida, como un cartel mal registrado. */}
        <p
          className="whitespace-nowrap text-[clamp(4.5rem,21vw,7.5rem)] font-semibold leading-[0.85] tracking-[-0.06em] lg:text-[7.25rem]"
          style={{ textShadow: `4px 5px 0 ${tone.ink}` }}
        >
          <span aria-hidden="true">−</span>
          <span className="sr-only">Descuento del </span>
          {discount.percent}
          <span className="text-[0.55em]">%</span>
        </p>
        <h2 className="u-display mt-5 break-words text-[1.9rem] sm:text-[2.2rem]">
          {discount.name}
        </h2>
        <p className="mt-2 max-w-[34ch] leading-snug">
          {n === 1 ? "En una bebida" : `En ${n} bebidas`}
          {only.length > 0 ? `, sólo en ${sizeNames(only)}` : ""}
          {discount.withExtras
            ? ". También bajan los adicionales que les pongas."
            : ". Los adicionales van a su precio normal."}
        </p>
        {n > SHOWN_PC ? (
          <Link href={categoryHref(ON_SALE)} className="btn btn-sm btn-paper mt-5 self-start lg:mt-auto">
            Ver todas con descuento
          </Link>
        ) : null}
      </div>

      <div
        ref={row}
        className="rail -mx-4 gap-4 px-4 pb-3 pt-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-5 lg:overflow-visible lg:px-0"
      >
        {products.slice(0, SHOWN).map((p, i) => (
          <ProductCard
            key={p.id}
            p={p}
            className={`w-[min(68vw,15.5rem)] scroll-ml-4 sm:scroll-ml-6 lg:w-auto ${
              i >= SHOWN_PC ? "lg:hidden" : ""
            }`}
          />
        ))}
      </div>
    </article>
  );
}
