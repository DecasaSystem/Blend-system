"use client";

import { useRef } from "react";
import SectionHead from "./SectionHead";
import VesselArt from "./VesselArt";
import InkField from "./InkField";
import { useCart } from "./CartProvider";
import { useSite } from "./SiteProvider";
import { useStamp } from "./useStamp";
import { flyToCart } from "@/lib/fly";
import { defaultOptions, firstSizeId, money, offerPriceOf, priceOf } from "@/lib/cart";

export default function DailyBlends() {
  const { add, openSheet } = useCart();
  const site = useSite();
  const grid = useRef<HTMLDivElement>(null);
  useStamp(grid);
  const { sections, dailyIds, dailyOffer, products, builderBases } = site;

  const today = new Intl.DateTimeFormat("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  // El equipo puede quitar del catálogo un producto que estaba de oferta.
  const items = dailyIds
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p) && Boolean(dailyOffer[p!.id]));

  if (items.length === 0) return null;

  return (
    <section id="del-dia" className="relative scroll-mt-[-2.5rem] overflow-hidden bg-paper-2 py-16 lg:py-24">
      <InkField
        className="opacity-45"
        blobs={[
          { color: "#FFD166", size: 26, x: -6, y: 6 },
          { color: "#8FD14F", size: 20, x: 84, y: 62 },
        ]}
      />

      <div className="relative mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10">
        <SectionHead
          copy={sections.daily}
          eyebrowSuffix={today}
          tone="#FF6A1A"
          right={
            <div className="sticker" style={{ background: "#8FD14F" }}>
              Se acaban a las 21:00
            </div>
          }
        />

        {/* Riel en móvil, rejilla a partir de sm */}
        <div ref={grid} className="rail -mx-4 mt-12 gap-4 px-4 pb-3 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-5 sm:px-0 lg:grid-cols-3">
          {items.map((p, idx) => {
            const offer = dailyOffer[p.id];
            const pct = Math.min(100, Math.round((offer.left / 30) * 100));
            const agotado = p.soldOut || offer.left <= 0;

            /* Lo que hay que arrastrar para que personalizarla no le quite el
               precio del día. */
            // La oferta se fija sobre el primer tamaño en que se vende la
            // bebida; los demás guardan su diferencia. Ése es el que se anuncia.
            const vasoBase = firstSizeId(p, site);
            const lista = priceOf(p, vasoBase, site);
            const oferta = {
              basePrice: offerPriceOf(p, offer.price, vasoBase, site),
              listPrice: lista,
              offerLabel: "Precio del día",
              maxQty: offer.left,
              keySuffix: "dia",
            };
            const personalizar = () => openSheet(p, { offer: oferta });

            return (
              <article
                key={p.id}
                // Más compacta en móvil: iba a 730px de alto (86% de un iPhone
                // estándar) por la ilustración grande y los márgenes sueltos.
                // A partir de sm conserva el tamaño «destacado» de antes.
                className="card-ink flex w-[80vw] max-w-[340px] flex-col p-4 sm:w-auto sm:max-w-none sm:p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="u-mono rounded-full bg-ink px-2.5 py-1 text-[0.58rem] text-paper">
                    0{idx + 1} / del día
                  </span>
                </div>

                {/* Igual que en el menú: la ilustración y el nombre abren la hoja. */}
                <button
                  type="button"
                  onClick={personalizar}
                  disabled={agotado}
                  className="relative mx-auto my-1.5 w-[42%] max-w-[130px] transition-transform duration-200 ease-[var(--ease-pop)] hover:-rotate-3 hover:scale-[1.07] disabled:cursor-not-allowed sm:my-2 sm:w-[62%] sm:max-w-[190px]"
                  style={{ filter: "drop-shadow(3px 5px 0 rgba(27,11,46,0.10))" }}
                  aria-label={`Personalizar ${p.name}`}
                >
                  <VesselArt
                    uid={`daily-${p.id}`}
                    vessel={p.vessel}
                    color={p.color}
                    ingredients={p.ingredients}
                    media={p.media}
                    mediaScale={p.mediaScale}
                    className="h-auto w-full"
                    alt={p.name}
                  />
                </button>

                <button
                  type="button"
                  onClick={personalizar}
                  disabled={agotado}
                  className="text-left disabled:cursor-not-allowed"
                >
                  <h3 className="u-display text-2xl leading-none sm:text-4xl">{p.name}</h3>
                  <p className="mt-2 line-clamp-2 text-[0.85rem] leading-snug text-ink/62 sm:text-[0.95rem] sm:leading-relaxed">
                    {p.tagline}
                  </p>
                </button>
                {offer.why ? (
                  <p className="u-mono mt-2 line-clamp-1 text-ink/40 sm:mt-3">{offer.why}</p>
                ) : null}

                <div className="mt-3 flex items-end gap-2 sm:mt-5 sm:gap-2.5">
                  <span className="u-price text-2xl sm:text-3xl" style={{ color: p.color }}>
                    {money(oferta.basePrice)}
                  </span>
                  <span className="u-mono mb-1 text-ink/35 line-through sm:mb-2">
                    {money(lista)}
                  </span>
                </div>

                <div className="mt-3 sm:mt-4">
                  <div className="u-mono mb-1.5 flex justify-between text-ink/45">
                    <span>Quedan {offer.left}</span>
                    <span>de 30</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full border-[1.5px] border-ink bg-paper">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, background: p.color }}
                    />
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2 sm:mt-5">
                  <button
                    type="button"
                    onClick={personalizar}
                    disabled={agotado}
                    className="min-h-11 shrink-0 rounded-full border-[1.5px] border-ink/25 px-3.5 text-[0.88rem] font-medium text-ink/70 transition-colors duration-150 hover:border-ink hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Personalizar
                  </button>
                  <button
                    type="button"
                    disabled={agotado}
                    onClick={(e) => {
                      flyToCart(e.currentTarget, p.color);
                      add({
                        productId: p.id,
                        // Separa esta línea de la misma bebida a precio de lista
                        keySuffix: "dia",
                        name: p.name,
                        color: p.color,
                        basePrice: oferta.basePrice,
                        listPrice: lista,
                        offerLabel: "Precio del día",
                        maxQty: offer.left,
                        options: defaultOptions(builderBases[0]?.name ?? "", vasoBase),
                      });
                    }}
                    className="btn btn-ube min-w-0 flex-1 whitespace-nowrap px-3 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {agotado ? "Agotado" : `Agregar ${money(oferta.basePrice)}`}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
