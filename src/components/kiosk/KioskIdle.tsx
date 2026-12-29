"use client";

import { useEffect, useMemo, useState } from "react";
import Logo from "../Logo";
import InkField from "../InkField";
import VesselArt from "../VesselArt";
import DiscountTag from "../DiscountTag";
import { useSite } from "../SiteProvider";
import { money } from "@/lib/cart";
import type { KioskConfig, Product } from "@/lib/content";
import { kioskAisles, kioskDeals, type KioskPrice } from "@/lib/kiosk-menu";
import { isVideoUrl, mediaUrl } from "@/lib/media";
import { Icon } from "./ui";

/** Lo que dura cada bebida en la pantalla de espera. */
const TURNO = 4500;
const MAXIMO = 8;

/**
 * Pantalla de espera del quiosco.
 *
 * Es la vitrina: pasan una a una las bebidas con descuento y las del día que de
 * verdad bajan de precio, con lo que cuestan hoy y lo que costaban. Sin
 * ninguna rebaja, enseña bebidas del menú sin prometer nada. Un toque en
 * cualquier parte empieza el pedido. Con video o foto propia, va de fondo y las
 * ofertas quedan en una franja abajo.
 */
export default function KioskIdle({
  kiosk,
  tienda,
  etiqueta,
  salida,
  onTocar,
}: {
  kiosk: KioskConfig;
  tienda: string;
  etiqueta: string;
  /** El candado para cerrar el quiosco. */
  salida: React.ReactNode;
  onTocar: () => void;
}) {
  const site = useSite();
  const deals = useMemo(() => kioskDeals(site), [site]);
  const vitrina = useMemo<{ product: Product; best?: KioskPrice; daily?: boolean }[]>(() => {
    if (deals.length > 0) return deals.slice(0, MAXIMO);
    // Una de cada parada, para que se vea la variedad.
    return kioskAisles(site)
      .flatMap((a) => a.products.filter((p) => !p.soldOut && p.media).slice(0, 1))
      .slice(0, MAXIMO)
      .map((product) => ({ product }));
  }, [site, deals]);

  const [turno, setTurno] = useState(0);
  const varias = vitrina.length > 1;
  useEffect(() => {
    if (!varias) return;
    const t = setInterval(() => setTurno((n) => n + 1), TURNO);
    return () => clearInterval(t);
  }, [varias]);

  if (!kiosk.enabled) {
    return (
      <main className="kiosk relative grid min-h-[calc(100dvh-var(--kiosk-top,0px))] place-items-center bg-ink px-6 text-center text-paper">
        <div className="absolute right-4 top-4">{salida}</div>
        <div>
          <div className="mx-auto flex w-fit items-center gap-3">
            <Logo size={44} />
            <span className="u-display text-4xl">BLEND</span>
          </div>
          <p className="u-display mt-8 text-5xl">El autopedido no está disponible</p>
          <p className="mt-4 text-2xl text-paper/80">Pide directamente en la barra.</p>
        </div>
      </main>
    );
  }

  const fondo = kiosk.idleVideo;
  const actual = vitrina[turno % Math.max(1, vitrina.length)];
  // El texto del equipo manda; si repite el del botón, no se dice dos veces.
  const subtitulo =
    kiosk.idleSubtitle.trim().toLocaleLowerCase("es") === "toca para empezar" ? "" : kiosk.idleSubtitle;

  return (
    <main className="kiosk relative h-[calc(100dvh-var(--kiosk-top,0px))] overflow-hidden bg-ink text-paper">
      <button
        type="button"
        onClick={onTocar}
        aria-label="Toca para empezar tu pedido"
        className="absolute inset-0 z-10 h-full w-full cursor-pointer"
      />
      <div className="absolute right-4 top-4 z-20">{salida}</div>

      {fondo && !isVideoUrl(fondo) ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaUrl(fondo, { width: 1920 })} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : fondo ? (
        <video src={fondo} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <InkField
          tone="dark"
          blobs={[{ color: "#7B3FF2", size: 46, x: -14, y: -10, opacity: 0.5 }]}
        />
      )}
      {fondo ? (
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/35 to-ink/30" aria-hidden="true" />
      ) : null}

      <div className="pointer-events-none relative z-[5] flex h-full flex-col p-10 max-sm:p-6">
        <div className="flex items-center gap-3">
          <Logo size={48} />
          <span className="leading-tight">
            <span className="u-display block text-3xl">BLEND</span>
            <span className="block text-base text-paper/70">
              {tienda}, {etiqueta}
            </span>
          </span>
        </div>

        {/* De lado, el texto a la izquierda y la bebida a la derecha; de pie, uno encima del otro. */}
        <div
          className={`flex min-h-0 flex-1 gap-6 portrait:flex-col landscape:items-center ${
            fondo ? "justify-end landscape:justify-between" : ""
          }`}
        >
          <div className="landscape:flex-1 portrait:mt-10">
            <h1 className="text-[clamp(3rem,13vmin,8rem)] leading-[0.92]">{kiosk.idleTitle}</h1>
            {subtitulo ? <p className="mt-4 text-2xl text-paper/85">{subtitulo}</p> : null}
            {deals.length > 0 ? (
              <p className="mt-5 max-w-[22ch] text-3xl font-medium leading-tight text-pulp">
                Hoy hay {deals.length === 1 ? "una bebida" : `${deals.length} bebidas`} con descuento
              </p>
            ) : null}
            <span className="btn btn-mango mt-8 h-20 px-10 text-3xl portrait:hidden">
              Toca para empezar <Icon name="next" className="h-8 w-8" />
            </span>
          </div>

          {actual ? (
            <Vitrina
              key={actual.product.id}
              item={actual}
              compacta={Boolean(fondo)}
              pasos={vitrina.length}
              paso={turno % vitrina.length}
            />
          ) : null}

          <span className="btn btn-mango h-24 w-full text-4xl landscape:hidden">
            Toca para empezar <Icon name="next" className="h-10 w-10" />
          </span>
        </div>
      </div>
    </main>
  );
}

function Vitrina({
  item: { product, best, daily },
  compacta,
  pasos,
  paso,
}: {
  item: { product: Product; best?: KioskPrice; daily?: boolean };
  /** Con video de fondo la bebida no compite con él: va en pequeño. */
  compacta: boolean;
  pasos: number;
  paso: number;
}) {
  return (
    <div
      className={`flex min-h-0 flex-col items-center justify-center landscape:h-full ${
        compacta ? "shrink-0 self-end landscape:w-[32%]" : "flex-1"
      }`}
    >
      <div className={`relative flex min-h-0 w-full justify-center ${compacta ? "h-[34vmin]" : "flex-1"}`}>
        {/* La tinta de la bebida detrás: la foto trae fondo transparente. */}
        <span
          className="absolute left-1/2 top-1/2 aspect-square h-[88%] max-w-full -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-paper/25"
          style={{ background: product.color }}
          aria-hidden="true"
        />
        <div className="drink-in relative h-full">
          <VesselArt
            uid={`espera-${product.id}`}
            vessel={product.vessel}
            color={product.color}
            ingredients={product.ingredients}
            media={product.media}
            mediaScale={product.mediaScale}
            sizes="(orientation: portrait) 70vw, 40vw"
            eager
            preview
            className="h-full w-auto"
            alt=""
          />
          {best ? (
            <span className="absolute -left-[6%] top-[10%] origin-center scale-[1.9]">
              {best.discount ? (
                <DiscountTag discount={best.discount} />
              ) : daily ? (
                <span className="inline-block -rotate-3 rounded-lg border-[1.5px] border-ink bg-matcha px-2 py-1 text-sm font-semibold text-ink shadow-[2px_2px_0_0_var(--color-ink)]">
                  Del día
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
      </div>
      <div className="swap-in mt-4 text-center">
        <p className="u-display text-4xl first-letter:uppercase">{product.name.trim()}</p>
        {best ? (
          <p className="mt-3 flex flex-wrap items-baseline justify-center gap-x-4 gap-y-1">
            <span className="text-2xl text-paper/85">{best.size.volume || best.size.label}</span>
            <span className="u-price text-5xl text-mango">{money(best.price)}</span>
            <s className="u-price text-2xl font-normal text-paper/70">{money(best.list)}</s>
          </p>
        ) : null}
        {pasos > 1 ? (
          <span className="mt-4 flex justify-center gap-2" aria-hidden="true">
            {Array.from({ length: pasos }, (_, i) => (
              <span key={i} className={`h-2.5 rounded-full ${i === paso ? "w-8 bg-mango" : "w-2.5 bg-paper/30"}`} />
            ))}
          </span>
        ) : null}
      </div>
    </div>
  );
}
