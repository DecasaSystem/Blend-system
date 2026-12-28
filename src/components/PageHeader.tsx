"use client";

import InkField from "./InkField";
import VesselArt from "./VesselArt";
import { useSite } from "./SiteProvider";
import type { SectionKey } from "@/lib/content";
import { mediaSet } from "@/lib/media";
import { menuSample } from "@/lib/recommended";

/**
 * Cabecera de cada página: una plancha de tinta a todo el ancho, un color por
 * página. El menú es matcha, las tiendas ube y el contacto mango, y se sabe
 * dónde se está antes de leer.
 *
 * Los textos son los mismos que el equipo edita en /equipo → Textos.
 */
const TONES = {
  matcha: {
    box: "bg-matcha text-ink",
    body: "text-ink/75",
    field: "light" as const,
    blobs: [
      { color: "#FFD166", size: 34, x: 58, y: -60, opacity: 0.85 },
      { color: "#FF6A1A", size: 20, x: 84, y: 20, opacity: 0.55 },
    ],
  },
  ube: {
    box: "bg-ube text-paper",
    body: "text-paper/80",
    field: "dark" as const,
    blobs: [
      { color: "#FF6A1A", size: 30, x: 60, y: -50, opacity: 0.7 },
      { color: "#4E9B34", size: 24, x: 80, y: 10, opacity: 0.7 },
    ],
  },
  mango: {
    box: "bg-mango text-ink",
    body: "text-ink/80",
    field: "light" as const,
    blobs: [
      { color: "#FFD166", size: 32, x: 58, y: -56, opacity: 0.8 },
      { color: "#F2557A", size: 22, x: 82, y: 14, opacity: 0.7 },
    ],
  },
};

export default function PageHeader({
  section,
  tone,
  drinks = false,
}: {
  section: SectionKey;
  tone: keyof typeof TONES;
  /** Tres bebidas del menú de pie sobre el borde. Sólo donde caben. */
  drinks?: boolean;
}) {
  const { sections, products, dailyIds } = useSite();
  const copy = sections[section];
  const t = TONES[tone];
  const row = drinks ? menuSample(products, dailyIds, 12) : [];
  // Mejor las que tienen foto: son las que dan ganas.
  const three = [...row.filter((p) => p.media), ...row.filter((p) => !p.media)].slice(0, 3);

  return (
    <header className={`relative isolate overflow-hidden border-b-[1.5px] border-ink ${t.box}`}>
      <InkField tone={t.field} blobs={t.blobs} className="-z-10" />

      <div className="mx-auto flex max-w-[1400px] items-end justify-between gap-8 px-4 sm:px-6 lg:px-10">
        <div className="max-w-2xl py-9 sm:py-12 lg:py-14">
          <h1 className="u-display text-[clamp(2.7rem,8vw,5.5rem)]">
            {copy.title} <span className="u-italic">{copy.accent}</span>
          </h1>
          {copy.body ? (
            <p className={`mt-4 max-w-xl text-lg leading-relaxed ${t.body}`}>{copy.body}</p>
          ) : null}
        </div>

        {three.length > 0 ? (
          <div className="hidden shrink-0 items-end lg:flex" aria-hidden="true">
            {three.map((p, i) => (
              <div
                key={p.id}
                className={`stand [&_img]:object-bottom ${i === 1 ? "z-10 w-44 xl:w-52" : "w-36 xl:w-44"} ${i > 0 ? "-ml-8" : ""}`}
                style={{ "--stamp-delay": `${60 + i * 60}ms` } as React.CSSProperties}
              >
                <VesselArt
                  uid={`cabecera-${p.id}`}
                  vessel={p.vessel}
                  color={p.color}
                  ingredients={p.ingredients}
                  media={p.media}
                  className="h-auto w-full"
                  alt=""
                />
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Imagen opcional de la sección, subida desde /equipo */}
      {copy.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          {...mediaSet(copy.image, "100vw", 1920)}
          alt=""
          className="h-[clamp(9rem,24vw,18rem)] w-full border-t-[1.5px] border-ink object-cover"
        />
      ) : null}
    </header>
  );
}
