"use client";

import { useState } from "react";
import { CARD_SIZES, mediaSet } from "@/lib/media";

/**
 * La foto de una bebida, sin huecos mientras carga.
 *
 * - En las tarjetas, detrás hay una gota del color de la bebida que se quita
 *   cuando la foto llega.
 * - En la ficha (`preview`), mientras baja la foto grande se ve la de la
 *   tarjeta, que el navegador ya tiene: la bebida aparece al instante y sólo
 *   gana nitidez.
 */
export default function ProductPhoto({
  src,
  alt,
  color,
  zoom,
  sizes,
  eager,
  preview,
}: {
  src: string;
  alt: string;
  color: string;
  zoom: number;
  sizes: string;
  eager: boolean;
  preview: boolean;
}) {
  const [loaded, setLoaded] = useState<string | null>(null);
  const ready = loaded === src;
  const style = zoom === 1 ? undefined : { transform: `scale(${zoom})` };
  const fit = "absolute inset-0 h-full w-full object-contain";

  return (
    <>
      {ready ? null : (
        <span
          aria-hidden="true"
          className="absolute inset-x-[18%] top-1/2 aspect-square -translate-y-1/2 rounded-full opacity-25"
          style={{ background: color }}
        />
      )}
      {preview && !ready ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img {...mediaSet(src, CARD_SIZES)} alt="" aria-hidden="true" className={fit} style={style} />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={src}
        // Si ya estaba en caché al hidratar, `onLoad` no llega a dispararse.
        ref={(el) => {
          if (el?.complete && el.naturalWidth && loaded !== src) setLoaded(src);
        }}
        {...mediaSet(src, sizes)}
        alt={alt}
        className={fit}
        style={style}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : undefined}
        decoding="async"
        onLoad={() => setLoaded(src)}
        onError={() => setLoaded(src)}
      />
    </>
  );
}
