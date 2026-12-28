"use client";

import { useEffect, useRef, useState } from "react";
import VesselArt from "./VesselArt";
import { useCart } from "./CartProvider";
import { useSite } from "./SiteProvider";
import {
  defaultOptions,
  firstSizeId,
  money,
  productDiscount,
  saleFrom,
  salePrice,
  sizesFor,
} from "@/lib/cart";
import DiscountTag from "./DiscountTag";
import type { Product } from "@/lib/content";
import { flyToCart } from "@/lib/fly";

/** Una bebida del menú. La usan el menú, sus resultados y la muestra de la portada. */
export default function ProductCard({
  p,
  className = "",
  eager = false,
}: {
  p: Product;
  className?: string;
  /** Se ve sin bajar: su foto se pide de una vez. */
  eager?: boolean;
}) {
  const { add, openSheet } = useCart();
  // El «+» se vuelve un chulo un momento: confirma en el mismo sitio donde se tocó.
  const [added, setAdded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const site = useSite();
  const { builderBases } = site;
  const sale = saleFrom(p, site);
  const promo = productDiscount(p, site);
  // Rebajada sólo en algunos tamaños: se dice en cuál y cuánto queda, y si no
  // es el que se agrega de un toque, el «+» abre la ficha en ese tamaño.
  const only = promo?.partial ? promo.sizes[0] : undefined;
  const onlySale = only ? salePrice(p, only.id, site) : null;
  const choose = Boolean(only) && !promo!.sizes.some((s) => s.id === firstSizeId(p, site));
  const open = () => openSheet(p, { size: only?.id });
  return (
    <article
      // `@container`: el botón «Editar» decide si se muestra según el
      // ancho real de la carta, no el de la pantalla.
      className={`card-ink group @container flex flex-col p-4 sm:p-5 ${p.soldOut ? "opacity-60" : ""} ${className}`}
    >
      {/* Altura fija aunque no haya etiqueta: si no, la foto de esa
          tarjeta sube y la fila queda desalineada. */}
      <div className="flex min-h-7 flex-wrap items-start justify-between gap-x-2 gap-y-1">
        {promo && !p.soldOut ? (
          <DiscountTag discount={promo.discount} only={promo.partial ? promo.sizes : undefined} />
        ) : null}
        {p.soldOut ? (
          <span className="sticker" style={{ background: "#EFE4FF" }}>
            Agotado
          </span>
        ) : p.badge ? (
          <span
            className="sticker"
            style={{ background: p.badge === "Nuevo" ? "#8FD14F" : "#FFD166" }}
          >
            {p.badge}
          </span>
        ) : null}
      </div>

      <button
        type="button"
        onClick={open}
        disabled={p.soldOut}
        className="relative mx-auto my-1 w-[72%] max-w-[170px] transition-transform duration-200 ease-[var(--ease-pop)] group-hover:-rotate-3 group-hover:scale-[1.07] disabled:cursor-not-allowed"
        style={{ filter: "drop-shadow(3px 5px 0 rgba(27,11,46,0.09))" }}
        aria-label={`Personalizar ${p.name}`}
      >
        <VesselArt
          uid={`menu-${p.id}`}
          vessel={p.vessel}
          color={p.color}
          ingredients={p.ingredients}
          media={p.media}
          mediaScale={p.mediaScale}
          eager={eager}
          className="h-auto w-full"
          alt={p.name}
        />
      </button>

      {/* En móvil no hay botón "Editar": el nombre y la ilustración abren la hoja. */}
      <button
        type="button"
        onClick={open}
        disabled={p.soldOut}
        className="text-left disabled:cursor-not-allowed"
      >
        <h3 className="u-display text-[1.35rem] leading-none sm:text-[1.75rem] lg:text-3xl">
          {p.name}
        </h3>
        <p className="mt-2 line-clamp-3 text-[0.8rem] leading-snug text-ink/60 sm:line-clamp-2 sm:text-[0.9rem]">
          {p.tagline}
        </p>
      </button>

      <div className="mt-3 flex gap-1.5">
        {/* Por posición: hay bebidas con ingredientes sin nombre o repetidos. */}
        {p.ingredients.map((ing, i) => (
          <span
            key={i}
            title={ing.name}
            className="h-3 w-3 rounded-full border border-ink/25"
            style={{ background: ing.color }}
          />
        ))}
      </div>

      {only && onlySale && !p.soldOut ? (
        <p className="mt-3 w-fit rounded-lg bg-mango/15 px-2 py-1 text-[0.85rem] leading-snug">
          {only.volume} a <b>{money(onlySale.price)}</b>{" "}
          <s className="whitespace-nowrap text-ink/60">{money(onlySale.list)}</s>
        </p>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 pt-4 @[14rem]:gap-2 sm:pt-5">
        {/* El menú anuncia el vaso más barato; el resto se ve al elegir.
            «desde» va encima, en su propia línea, y el tamaño del precio
            lo decide el ancho real de la tarjeta (`@container`): en la
            rejilla de un teléfono mide 150–170 px y con el precio grande
            el botón de agregar se le montaba encima. Si aun así no cabe,
            el botón baja a su propia línea (`flex-wrap` + `ml-auto`). */}
        <span className="u-price min-w-0 text-[0.95rem] @[14rem]:text-lg @[18rem]:text-xl">
          {sizesFor(p, site).length > 1 || sale.discount ? (
            <span className="u-mono block text-[0.55rem] leading-none text-ink/40">
              {sizesFor(p, site).length > 1 ? "desde " : null}
              {sale.discount ? (
                <s className="whitespace-nowrap tracking-normal text-ink/55">{money(sale.list)}</s>
              ) : null}
            </span>
          ) : null}
          {money(sale.price)}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {/* Sólo si la carta tiene ≥ 16rem de contenido, que es lo que
              cabe junto al precio. En móvil y en cartas estrechas el
              nombre y la ilustración ya abren la hoja. */}
          <button
            type="button"
            onClick={open}
            disabled={p.soldOut}
            className="hidden min-h-11 items-center rounded-full border-[1.5px] border-ink/20 px-3.5 text-[0.88rem] font-medium text-ink/70 transition-colors duration-150 hover:border-ink hover:text-ink disabled:opacity-40 @[16rem]:inline-flex"
          >
            Editar
          </button>
          <button
            type="button"
            disabled={p.soldOut}
            onClick={(e) => {
              if (choose) return open();
              flyToCart(e.currentTarget, p.color);
              setAdded(true);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => setAdded(false), 900);
              add({
                productId: p.id,
                name: p.name,
                color: p.color,
                basePrice: salePrice(p, firstSizeId(p, site), site).price,
                options: defaultOptions(builderBases[0]?.name ?? "", firstSizeId(p, site)),
              });
            }}
            className={`grid h-10 w-10 place-items-center rounded-full border-[1.5px] border-ink text-white transition-[transform,background-color] duration-150 active:scale-90 ${
              added ? "bg-matcha-deep" : "bg-mango hover:bg-mango-deep"
            } disabled:bg-ink/20 disabled:text-ink/40 @[14rem]:h-11 @[14rem]:w-11`}
            aria-label={choose ? `Elegir el tamaño de ${p.name}` : `Agregar ${p.name} al pedido`}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path
                key={added ? "listo" : "mas"}
                className={added ? "check-draw" : undefined}
                pathLength={added ? 1 : undefined}
                fill="none"
                strokeLinejoin="round"
                d={added ? "M2 8.5l4 4 8-9" : "M8 1v14M1 8h14"}
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </div>
    </article>
  );
}
