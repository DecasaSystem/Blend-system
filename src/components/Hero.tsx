"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import InkField from "./InkField";
import VesselArt from "./VesselArt";
import { useSite } from "./SiteProvider";
import { isVideoUrl, mediaSet, mediaUrl } from "@/lib/media";
import { artScaleOf, PORTRAIT_QUERY, type Slide } from "@/lib/content";
import { resolveHref } from "@/lib/routes";

const DURATION = 7200;

/** Lo que mide la foto principal en cada pantalla, con el tamaño que le dio el equipo. */
function artSizes(slide: Slide) {
  const k = artScaleOf(slide) / 100;
  const px = (n: number) => `${Math.round(n * k)}px`;
  return `(min-width: 1024px) ${px(400)}, (min-width: 640px) ${px(260)}, ${px(170)}`;
}

/** Baja una foto antes de que haga falta, en el mismo ancho en que se va a pintar. */
function warm(set: { src?: string; srcSet?: string; sizes?: string }) {
  if (!set.src) return;
  const img = new Image();
  if (set.sizes) img.sizes = set.sizes;
  if (set.srcSet) img.srcset = set.srcSet;
  img.src = set.src;
}

export default function Hero() {
  const { slides, brand, stores } = useSite();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  // El equipo puede borrar slides mientras se mira: el índice se queda dentro.
  const slide = slides[Math.min(i, slides.length - 1)];

  const go = useCallback(
    (next: number) => {
      if (slides.length === 0) return;
      setI((next + slides.length) % slides.length);
    },
    [slides.length],
  );

  useEffect(() => {
    if (paused || slides.length < 2) return;
    const t = setTimeout(() => go(i + 1), DURATION);
    return () => clearTimeout(t);
  }, [i, paused, go, slides.length]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) setPaused(true);
  }, []);

  // ¿Pantalla de pie? Sólo decide cuando hay un video de por medio; con dos
  // fotos manda `<picture>`. Empieza en falso: el servidor no sabe la pantalla.
  const [portrait, setPortrait] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(PORTRAIT_QUERY);
    const sync = () => setPortrait(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // El siguiente slide se va bajando mientras se mira éste: al pasar ya está.
  const next = slides.length > 1 ? slides[(i + 1) % slides.length] : undefined;
  useEffect(() => {
    if (!next) return;
    const t = setTimeout(() => {
      const back = portrait && next.media && next.mediaMobile ? next.mediaMobile : next.media;
      if (back && !isVideoUrl(back)) {
        warm(mediaSet(back, "100vw", back === next.mediaMobile ? 1200 : 1920));
      }
      if (next.art) warm(mediaSet(next.art, artSizes(next)));
    }, 1800);
    return () => clearTimeout(t);
  }, [next, portrait]);

  // Sin slides no hay carrusel: mejor nada que una pantalla rota.
  if (!slide) return null;

  // Cuánto se ve el fondo. Por defecto apagado a la mitad para que el texto lea.
  const mediaOpacity = Math.min(100, Math.max(0, slide.mediaOpacity ?? 55)) / 100;

  // Fondo vertical: sólo si hay fondo principal (el campo vive debajo de él).
  // Con dos fotos lo resuelve `<picture>`; si hay un video de por medio, se
  // elige aquí según la pantalla.
  const mobileBg = slide.media ? slide.mediaMobile : undefined;
  const anyVideo =
    (slide.media ? isVideoUrl(slide.media) : false) || (mobileBg ? isVideoUrl(mobileBg) : false);
  const bg = portrait && mobileBg ? mobileBg : slide.media;

  return (
    <section
      id="top"
      className="relative isolate overflow-hidden bg-ink text-paper"
      // Solo el ratón pausa: en táctil, "mouseenter" se dispara al tocar y dejaría el carrusel detenido.
      onPointerEnter={(e) => e.pointerType === "mouse" && setPaused(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setPaused(false)}
      onTouchStart={(e) => {
        touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }}
      onTouchEnd={(e) => {
        if (!touch.current) return;
        const dx = e.changedTouches[0].clientX - touch.current.x;
        const dy = e.changedTouches[0].clientY - touch.current.y;
        // Horizontal de verdad: no robar el scroll vertical.
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          go(i + (dx < 0 ? 1 : -1));
        }
        touch.current = null;
      }}
      aria-roledescription="carrusel"
      aria-label="Destacados de la temporada"
    >
      {/* Fondo: video del equipo o composición de tintas */}
      <div className="absolute inset-0 -z-10">
        {slide.media && slide.mediaMobile && !anyVideo ? (
          /* Dos fotos: `<picture>` deja que el navegador baje sólo la que va
             con la pantalla, desde el HTML y sin esperar a JavaScript. */
          <picture key={slide.id} className="fade-in block h-full w-full">
            <source
              media={PORTRAIT_QUERY}
              sizes="100vw"
              srcSet={mediaSet(slide.mediaMobile, "100vw").srcSet ?? slide.mediaMobile}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              {...mediaSet(slide.media, "100vw", 1920)}
              alt=""
              fetchPriority="high"
              className="h-full w-full object-cover"
              style={{ opacity: mediaOpacity }}
            />
          </picture>
        ) : bg ? (
          isVideoUrl(bg) ? (
            <video
              key={`${slide.id}-${bg}`}
              src={mediaUrl(bg, { width: 1600 })}
              autoPlay
              muted
              loop
              playsInline
              // El video del carrusel no debe frenar la primera pintada.
              preload="metadata"
              className="fade-in h-full w-full object-cover"
              style={{ opacity: mediaOpacity }}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${slide.id}-${bg}`}
              {...mediaSet(bg, "100vw", 1920)}
              alt=""
              // Es lo primero que se ve: se pide con prioridad, no en diferido.
              fetchPriority="high"
              className="fade-in h-full w-full object-cover"
              style={{ opacity: mediaOpacity }}
            />
          )
        ) : (
          <>
            <InkField
              key={slide.id}
              tone="dark"
              blobs={[
                { color: slide.tone, size: 62, x: 46, y: -14, opacity: 0.55 },
                { color: "#7B3FF2", size: 54, x: 4, y: 30, opacity: 0.45 },
                { color: "#8FD14F", size: 40, x: 62, y: 52, opacity: 0.32 },
                { color: "#FF6A1A", size: 34, x: 22, y: 66, opacity: 0.34 },
              ]}
            />
            <div
              className="swirl absolute -right-[28%] top-[-20%] h-[130%] w-[80%] rounded-full opacity-[0.18]"
              style={{
                background: `conic-gradient(from 0deg, transparent, ${slide.tone}, transparent 55%, #7B3FF2, transparent)`,
              }}
              aria-hidden="true"
            />
          </>
        )}
        {/* Velo para que el titular lea. Sobre una foto se afloja: si no, daría
            igual lo que suba el equipo. La izquierda sigue densa por el texto. */}
        <div
          className={
            slide.media
              ? "absolute inset-0 bg-gradient-to-r from-ink via-ink/60 to-transparent"
              : "absolute inset-0 bg-gradient-to-r from-ink via-ink/78 to-ink/25"
          }
        />
      </div>

      <div className="mx-auto grid max-w-[1400px] gap-8 px-4 pb-14 pt-10 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-4 lg:px-10 lg:pb-20 lg:pt-14">
        {/* Texto */}
        <div key={slide.id} className="hero-copy relative order-2 lg:order-1">
          <p className="u-mono mb-5 flex items-center gap-2.5 text-paper/60">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ background: slide.tone }}
            />
            {slide.kicker}
          </p>

          <h1 className="u-display text-[clamp(3.2rem,13vw,8.5rem)]">
            {slide.title}
            <br />
            <span className="u-italic" style={{ color: slide.tone }}>
              {slide.accent}
            </span>
          </h1>

          <p className="mt-7 max-w-md text-lg leading-relaxed text-paper/72 sm:text-xl lg:mt-9">
            {slide.body}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href={resolveHref(slide.cta.href)} className="btn btn-mango btn-lg">
              {slide.cta.label}
            </Link>
            <Link
              href="/tiendas"
              className="btn btn-lg btn-ghost border-paper/45 text-paper hover:bg-paper/10"
            >
              Dónde estamos
            </Link>
          </div>
        </div>

        {/* Foto del equipo o, si no la han subido, el recipiente ilustrado */}
        <div className="relative order-1 flex justify-center lg:order-2 lg:justify-end">
          {/* `--art`: el tamaño que el equipo le da a la foto (1 = normal).
              Cambia el ancho real de la caja, no un `scale` encima: así el
              texto se reacomoda en vez de quedar tapado. En PC no pasa del
              ancho de la columna (`lg:w-full`). */}
          <div
            key={slide.id}
            className="drink-in w-[calc(42%*var(--art))] max-w-[calc(190px*var(--art))] sm:w-[calc(38%*var(--art))] sm:max-w-[calc(260px*var(--art))] lg:w-full lg:max-w-[calc(400px*var(--art))]"
            style={{ "--art": slide.art ? artScaleOf(slide) / 100 : 1 } as React.CSSProperties}
          >
            <div className="bob">
            {slide.art ? (
              // eslint-disable-next-line @next/next/no-img-element
              /* Sin marco ni recorte: la foto flota igual que la ilustración
                 que sustituye. Con `aspect-square`, `object-cover` y un borde,
                 un PNG recortado enseñaba el fondo oscuro del carrusel dentro
                 de la caja y parecía un rectángulo negro. Las esquinas
                 redondeadas se quedan: en un recorte no se ven —no hay nada
                 que redondear— y en una foto rectangular sientan bien.
                 El alto crece con el tamaño que elija el equipo, pero con
                 tope en la pantalla: a 180 % una foto alta sacaba de la vista
                 el titular. Teléfono vertical, media pantalla; tablet y
                 teléfono acostado (foto encima del texto), el 60 % de siempre;
                 PC (foto al lado), tres cuartos. A 100 % el tope no la toca. */
              <img
                key={`art-${slide.id}`}
                {...mediaSet(slide.art, artSizes(slide))}
                alt=""
                fetchPriority="high"
                className="h-auto max-h-[min(calc(60vh*var(--art)),50svh)] sm:max-h-[min(calc(60vh*var(--art)),60vh)] lg:max-h-[min(calc(60vh*var(--art)),75svh)] w-full rounded-[32px] object-contain drop-shadow-[0_24px_40px_rgba(0,0,0,0.45)]"
              />
            ) : (
              <VesselArt
                uid={`hero-${slide.id}`}
                vessel={slide.vessel}
                color={slide.tone}
                ingredients={[
                  { name: "", color: "#FF6A1A" },
                  { name: "", color: "#7B3FF2" },
                  { name: "", color: "#8FD14F" },
                ]}
                className="h-auto w-full drop-shadow-[0_24px_40px_rgba(0,0,0,0.45)]"
                alt=""
                outline="#F7F1FF"
                empty="#241038"
              />
            )}
            </div>
          </div>
        </div>
      </div>

      {/* Controles + datos */}
      <div className="relative border-t-[1.5px] border-paper/15">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-6 lg:px-10">
          <div className="flex items-center gap-2" role="tablist" aria-label="Slides">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={idx === i}
                aria-label={`${s.kicker}`}
                onClick={() => go(idx)}
                className="group relative grid h-11 w-16 place-items-center overflow-hidden rounded-full border-[1.5px] border-paper/25 transition-colors duration-150 hover:border-paper/70"
              >
                {/* Se va llenando: dice cuánto falta para el siguiente. En
                    pausa se queda lleno, porque entonces no falta nada. */}
                {idx === i ? (
                  <span
                    key={paused ? "pausa" : "corre"}
                    className={`absolute inset-0 origin-left ${
                      paused || slides.length < 2 ? "" : "slide-progress"
                    }`}
                    style={{ background: s.tone, animationDuration: `${DURATION}ms` }}
                  />
                ) : null}
                <span
                  className="u-mono relative text-[0.58rem] transition-colors"
                  style={{ color: idx === i ? "#fff" : "rgba(247,241,255,0.7)" }}
                >
                  0{idx + 1}
                </span>
              </button>
            ))}
          </div>

          <div className="u-mono ml-auto flex flex-wrap items-center gap-x-5 gap-y-1 text-paper/50 sm:pr-12">
            <span>{brand.delivery}</span>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span>Sin azúcar añadida</span>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span>
              {stores.length} {stores.length === 1 ? "tienda" : "tiendas"}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
