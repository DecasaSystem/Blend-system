"use client";

import VesselArt from "@/components/VesselArt";
import { daySizes, money } from "@/lib/cart";
import { isVideoUrl, mediaUrl } from "@/lib/media";
import type { Product } from "@/lib/content";
import type { SiteContent } from "@/lib/site";
import { isSampleSlide, PARTS, type PartId } from "./parts";

/**
 * La entrada de «Contenido»: un dibujo de la tienda con lo que tiene ahora.
 *
 * Nadie llega pensando «voy a editar el carrusel»; llega pensando en lo que vio
 * en la página. Por eso se elige tocando el sitio donde está, y arriba van las
 * cinco o seis cosas que se cambian casi siempre, dichas como tareas.
 */

const TASKS: { label: string; part: PartId }[] = [
  { label: "Marcar algo agotado", part: "menu" },
  { label: "Cambiar un precio o una foto", part: "menu" },
  { label: "Poner las ofertas de hoy", part: "dia" },
  { label: "Cambiar la portada", part: "carrusel" },
  { label: "Cambiar el horario de una sede", part: "tiendas" },
  { label: "Cambiar lo que vale el domicilio", part: "precios" },
];

export default function ContentHome({
  draft,
  badOffers,
  onOpen,
}: {
  draft: SiteContent;
  /** Cuántas ofertas del día no bajan el precio. */
  badOffers: number;
  onOpen: (part: PartId) => void;
}) {
  const slide = draft.slides[0];
  const samples = draft.slides.filter(isSampleSlide).length;
  const daily = draft.dailyIds
    .map((id) => draft.products.find((p) => p.id === id))
    .filter((p) => p !== undefined);
  const soldOut = draft.products.filter((p) => p.soldOut).length;
  const photos = draft.products.filter((p) => p.media).slice(0, 4);
  const slideBg = slide?.media && !isVideoUrl(slide.media) ? slide.media : undefined;

  const part = (id: PartId) => ({ id, onOpen });

  return (
    <>
      <section className="mt-7">
        <h2 className="u-display text-[1.5rem]">Lo que más se cambia</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {TASKS.map((t) => (
            <li key={t.label}>
              <button
                type="button"
                onClick={() => onOpen(t.part)}
                className="team-tab min-h-12 rounded-2xl border-[1.5px] border-ink bg-white px-4 py-2 text-left font-medium leading-tight hover:bg-pulp"
              >
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-9">
        <h2 className="u-display text-[1.5rem]">O toca la parte de la tienda</h2>
        <p className="mt-1.5 leading-snug text-ink/70">Así está ahora, de arriba a abajo.</p>

        <div className="mt-4 grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <Page title="Portada">
            <Band {...part("marca")} className="bg-ink text-paper" note="y el logo">
              <p className="truncate text-[0.9rem] text-paper/80">
                {draft.marquee.filter(Boolean).slice(0, 3).join("   ") || "Sin mensajes en la cinta"}
              </p>
            </Band>

            <Band
              {...part("carrusel")}
              className="min-h-44 bg-paper-2"
              alert={
                samples > 0
                  ? samples === 1
                    ? "Una pantalla tiene el texto de ejemplo"
                    : `${samples} pantallas tienen el texto de ejemplo`
                  : undefined
              }
              note={draft.slides.length === 1 ? "1 pantalla" : `${draft.slides.length} pantallas`}
            >
              {slideBg ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={mediaUrl(slideBg, { width: 700 })}
                  alt=""
                  className="absolute inset-0 -z-10 h-full w-full object-cover"
                  style={{ opacity: (slide.mediaOpacity ?? 55) / 100 }}
                />
              ) : null}
              {slide ? (
                <div className="flex items-end justify-between gap-3">
                  <p className="u-display min-w-0 break-words text-[1.9rem] leading-[0.95]">
                    {slide.title}
                    <span className="block" style={{ color: slide.tone }}>
                      {slide.accent}
                    </span>
                  </p>
                  {slide.art ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={mediaUrl(slide.art, { width: 240 })}
                      alt=""
                      className="h-28 w-24 shrink-0 object-contain"
                    />
                  ) : null}
                </div>
              ) : null}
            </Band>

            <Band
              {...part("dia")}
              className="bg-white"
              alert={
                badOffers > 0
                  ? badOffers === 1
                    ? "Una oferta no baja el precio"
                    : `${badOffers} ofertas no bajan el precio`
                  : undefined
              }
            >
              <ul className="grid grid-cols-3 gap-2">
                {daily.map((p) => (
                  <li key={p.id} className="min-w-0 text-center">
                    <Photo p={p} className="mx-auto h-16 w-16" />
                    <span className="mt-1.5 block truncate text-[0.9rem] font-medium first-letter:uppercase">
                      {p.name}
                    </span>
                    <span className="block text-[0.9rem] text-ink/75">
                      {(() => {
                        const first = daySizes(p, draft.dailyOffer[p.id], draft)[0];
                        return first ? `${first.size.volume} a ${money(first.price)}` : "Sin precio";
                      })()}
                    </span>
                  </li>
                ))}
              </ul>
              {daily.length === 0 ? <p className="text-ink/70">Sin ofertas hoy</p> : null}
            </Band>

            <Band {...part("constructor")} className="bg-ink text-paper">
              <p className="flex flex-wrap gap-1.5">
                {draft.builderIngredients.slice(0, 14).map((i, k) => (
                  <span
                    key={k}
                    title={i.name}
                    className="h-6 w-6 rounded-full border-[1.5px] border-paper/50"
                    style={{ background: i.color }}
                  />
                ))}
              </p>
              <p className="mt-2 text-[0.92rem] text-paper/80">
                {draft.builderBases.length} bases y {draft.builderIngredients.length} ingredientes
              </p>
            </Band>

            <Band {...part("textos")} className="bg-white">
              <p className="leading-snug text-ink/75">
                Pasos, sellos y los títulos de cada sección. También las {draft.faqs.length} preguntas
                de la página de contacto.
              </p>
            </Band>
          </Page>

          <div className="grid gap-5">
            <Page title="Menú">
              <Band
                {...part("menu")}
                className="bg-white"
                note={soldOut > 0 ? (soldOut === 1 ? "1 agotada" : `${soldOut} agotadas`) : undefined}
              >
                <div className="flex gap-2">
                  {photos.map((p) => (
                    <Photo key={p.id} p={p} className="h-16 w-16" />
                  ))}
                </div>
                <p className="mt-2 text-[0.95rem] text-ink/75">
                  {draft.products.length} productos en {draft.categories.length} categorías
                </p>
              </Band>
              <Band {...part("precios")} className="bg-paper-2">
                <p className="leading-snug text-ink/80">
                  {draft.toppings.length === 1 ? "1 adicional" : `${draft.toppings.length} adicionales`} y{" "}
                  {draft.sides.length === 1 ? "1 extra" : `${draft.sides.length} extras`}.
                  Domicilio a {money(draft.pricing.delivery.fee)}, gratis desde{" "}
                  {money(draft.pricing.delivery.freeFrom)}.
                </p>
              </Band>
            </Page>

            <Page title="Tiendas">
              <Band {...part("tiendas")} className="bg-white">
                <ul className="grid gap-1.5">
                  {draft.stores.map((s) => (
                    <li key={s.id} className="leading-snug">
                      <span className="font-medium">{s.name}</span>
                      <span className="block text-[0.92rem] text-ink/75">{s.hours}</span>
                    </li>
                  ))}
                </ul>
              </Band>
            </Page>
          </div>
        </div>
      </section>
    </>
  );
}

/** Una página de la tienda, como se ve en el navegador. */
function Page({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[22px] border-[1.5px] border-ink bg-white">
      <p className="border-b-[1.5px] border-ink bg-paper px-4 py-2 font-semibold">{title}</p>
      <div className="divide-y-[1.5px] divide-ink">{children}</div>
    </div>
  );
}

/** Una franja de la página: se toca entera y abre su parte. */
function Band({
  id,
  onOpen,
  note,
  alert,
  className,
  children,
}: {
  id: PartId;
  onOpen: (part: PartId) => void;
  note?: string;
  alert?: string;
  className: string;
  children: React.ReactNode;
}) {
  const { label } = PARTS.find((p) => p.id === id)!;
  return (
    <div className={`group relative isolate flex flex-col gap-3 p-4 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="min-w-0 text-[1.05rem] font-semibold leading-tight">
          {label}
          {note ? <span className="font-normal opacity-75"> ({note})</span> : null}
        </h3>
        {/* El botón ocupa toda la franja; lo que se lee es sólo «Cambiar». */}
        <button
          type="button"
          onClick={() => onOpen(id)}
          aria-label={label}
          className="shrink-0 rounded-full after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-ube"
        >
          <span className="block rounded-full border-[1.5px] border-ink bg-white px-3.5 py-1.5 text-[0.92rem] font-semibold text-ink transition-colors duration-100 group-hover:bg-pulp">
            Cambiar
          </span>
        </button>
      </div>
      <div className="mt-auto min-w-0">{children}</div>
      {alert ? (
        <p className="w-fit rounded-full border-[1.5px] border-ink bg-mango px-3 py-1 text-[0.9rem] font-medium text-ink">
          {alert}
        </p>
      ) : null}
    </div>
  );
}

export function Photo({ p, className }: { p: Product; className: string }) {
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-2xl border-[1.5px] border-ink/20 bg-paper-2 ${className}`}
    >
      <VesselArt
        uid={`edita-${p.id}`}
        vessel={p.vessel}
        color={p.color}
        ingredients={p.ingredients}
        media={p.media}
        mediaScale={p.mediaScale}
        sizes="64px"
        className="h-[88%] w-auto"
        alt=""
      />
    </span>
  );
}

