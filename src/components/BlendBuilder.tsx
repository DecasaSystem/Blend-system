"use client";

import { useCallback, useMemo, useState } from "react";
import SectionHead from "./SectionHead";
import InkField from "./InkField";
import { useCart } from "./CartProvider";
import { useSite } from "./SiteProvider";
import { useCollapsed } from "./useCollapsed";
import { flyToCart } from "@/lib/fly";
import {
  builderOptions,
  builderPrice,
  builderSizePrice,
  builderSizes,
  money,
  sideLine,
  unitPrice,
} from "@/lib/cart";
import type { BuilderItem } from "@/lib/content";
import type { Topping } from "@/lib/site";

const hexToRgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const rgbToHex = (rgb: number[]) =>
  "#" +
  rgb
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");

/** Mezcla sustractiva sencilla: las tintas se oscurecen entre sí, la base aclara. */
function mixColors(inks: string[], base: string) {
  if (inks.length === 0) return base;
  const acc = inks
    .map(hexToRgb)
    .reduce((a, c) => a.map((v, i) => (v * c[i]) / 255), [255, 255, 255]);
  const b = hexToRgb(base);
  const lifted = acc.map((v, i) => v * 0.86 + b[i] * 0.14);
  const boosted = lifted.map((v) => v + (255 - v) * 0.08);
  return rgbToHex(boosted);
}

const NAMES = [
  "Terco",
  "Descalzo",
  "Eléctrico",
  "Nocturno",
  "Tranquilo",
  "Insistente",
  "Recién Hecho",
];

/** El chip que despliega o recoge el resto de opciones, sobre la tinta. */
function MoreChip({
  expanded,
  hidden,
  onClick,
}: {
  expanded: boolean;
  hidden: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      className="rounded-full border-[1.5px] border-dashed border-paper/35 px-3.5 py-2.5 text-[0.85rem] text-paper/60 transition-colors hover:border-paper hover:text-paper"
    >
      {expanded ? "Ver menos" : `+${hidden} más`}
    </button>
  );
}

export default function BlendBuilder() {
  const { add } = useCart();
  const { sections, builder, builderBases, builderIngredients, pricing, toppings, sides, sizes } =
    useSite();
  const MAX = builder.max;

  // El vaso va primero: sin él la barra no sabe cuánto preparar ni cuánto
  // cobrar. Se guarda el id; si el equipo quita ese tamaño, cae al primero.
  const vasos = builderSizes(pricing, sizes);
  const [sizeId, setSizeId] = useState(vasos[0]?.id ?? "");
  const size = vasos.find((s) => s.id === sizeId) ?? vasos[0];

  const [baseName, setBaseName] = useState(builderBases[0]?.name ?? "");
  // Lo que viene marcado al abrir lo decide el equipo; ya llega filtrado a
  // ingredientes que existen y sin pasar del máximo (ver `builderRules`).
  const [picked, setPicked] = useState<string[]>(builder.preset);
  const [extras, setExtras] = useState<string[]>([]);
  // Van aparte del blend: cada uno entra al carrito como su propia línea.
  const [apart, setApart] = useState<string[]>([]);

  // Se guarda el nombre, no el objeto: el equipo puede editar las bases.
  // El último respaldo cubre el caso de que las borre todas.
  const base: BuilderItem = builderBases.find((b) => b.name === baseName) ??
    builderBases[0] ?? { name: "", color: "#F0E6D6" };

  const chosen = picked
    .map((n) => builderIngredients.find((i) => i.name === n))
    .filter((i): i is BuilderItem => Boolean(i));
  const inks = chosen.map((i) => i.color);

  const color = useMemo(() => mixColors(inks, base.color), [inks, base.color]);

  // Calorías sólo si el equipo las puso; un cero inventado sería mentir.
  const kcal = (base.kcal ?? 0) + chosen.reduce((n, i) => n + (i.kcal ?? 0), 0);

  const offerToppings = builder.toppings && toppings.length > 0;

  /*
   * Con muchas opciones la sección se alargaba sin fin: se enseñan las
   * primeras y un chip «+N más» despliega el resto. Lo marcado se ve siempre.
   */
  const isPicked = useCallback((i: BuilderItem) => picked.includes(i.name), [picked]);
  const isExtra = useCallback((t: Topping) => extras.includes(t.name), [extras]);
  const ingredientList = useCollapsed(builderIngredients, isPicked, 8);
  const toppingList = useCollapsed(toppings, isExtra, 6);
  const isApart = useCallback((t: Topping) => apart.includes(t.name), [apart]);
  const sideList = useCollapsed(sides, isApart, 6);
  const pickedSides = sides.filter(isApart);
  const sidesTotal = pickedSides.reduce((n, t) => n + t.price, 0);
  const options = builderOptions(base.name, offerToppings ? extras : [], "", size?.id ?? "");
  // Se cotiza lo que existe, igual que hará el servidor al cobrar.
  const start = (size && builderSizePrice(size.id, pricing, sizes)) ?? pricing.builder.base;
  const basePrice = builderPrice(chosen.length, pricing, builder, start);
  const price = unitPrice(basePrice, options, toppings);
  const extrasTotal = price - basePrice;

  const name = picked.length
    ? `${picked[0]} ${NAMES[(picked.length + picked[0].length) % NAMES.length]}`
    : "Tu blend";

  const toggle = (n: string) =>
    setPicked((prev) =>
      prev.includes(n) ? prev.filter((x) => x !== n) : prev.length >= MAX ? prev : [...prev, n],
    );

  const toggleExtra = (n: string) =>
    setExtras((prev) => (prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n]));

  const toggleApart = (n: string) =>
    setApart((prev) => (prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n]));

  const reset = () => {
    setPicked([]);
    setExtras([]);
    setApart([]);
  };

  // Lo que se lleva, en una línea, justo encima del botón: tamaño, base y receta.
  const summary = [size ? `${size.label} ${size.volume}` : null, base.name, ...picked]
    .filter(Boolean)
    .join(" · ");

  return (
    <section id="constructor" className="relative scroll-mt-[-2.5rem] overflow-clip bg-ink py-16 text-paper lg:py-24">
      <InkField
        tone="dark"
        blobs={[
          { color: "#7B3FF2", size: 44, x: -10, y: 10, opacity: 0.4 },
          { color: color, size: 38, x: 68, y: 34, opacity: 0.32 },
          { color: "#FF6A1A", size: 26, x: 30, y: 74, opacity: 0.26 },
        ]}
      />

      <div className="relative mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10">
        <SectionHead copy={sections.builder} tone={color} invert />

        <div className="mt-12 grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
          {/* Vista previa. En móvil va primero y compacta; en PC se queda a la
              vista mientras se baja por las opciones. */}
          <div className="order-1 lg:sticky lg:top-24 lg:self-start">
            <div className="relative rounded-[30px] border-[1.5px] border-paper/20 bg-paper/[0.04] p-6 backdrop-blur-sm">
              <div className="relative mx-auto grid h-44 w-44 place-items-center sm:h-72 sm:w-72">
                <span
                  className="absolute inset-0 rounded-full transition-colors duration-300"
                  style={{ background: color, filter: "blur(28px)", opacity: 0.55 }}
                />
                <span
                  className="relative h-32 w-32 rounded-full border-[1.5px] border-paper/40 transition-colors duration-300 sm:h-52 sm:w-52"
                  style={{ background: color }}
                />
                {inks.map((c, i) => {
                  // Las tintas se reparten en círculo: el máximo lo pone el
                  // equipo, así que no hay una lista fija de posiciones.
                  const angle = (i / Math.max(3, inks.length)) * Math.PI * 2;
                  const x = Math.round(Math.cos(angle) * 30);
                  const y = Math.round(Math.sin(angle) * 30);
                  return (
                    // La clave es el ingrediente: al elegir uno, sólo cae su gota.
                    <span
                      key={picked[i]}
                      className="ink-drop absolute h-20 w-20 rounded-full transition-transform duration-300 sm:h-32 sm:w-32"
                      style={{
                        mixBlendMode: "screen",
                        opacity: 0.5,
                        transform: `translate(${x}px, ${y}px)`,
                      }}
                    >
                      <span
                        className="drift block h-full w-full rounded-full"
                        style={{ background: c, animationDelay: `${i * -5}s` }}
                      />
                    </span>
                  );
                })}
              </div>

              <div className="mt-5 text-center sm:mt-6">
                <p className="u-mono text-paper/45">Se llamaría</p>
                <p className="u-display mt-1 text-3xl sm:text-5xl">{name}</p>
                {size ? (
                  <p className="u-mono mt-2 text-paper/55">
                    {size.label} · {size.volume}
                  </p>
                ) : null}
              </div>

              <dl
                className={`mt-6 grid gap-2 border-t-[1.5px] border-paper/15 pt-5 text-center ${
                  kcal > 0 ? "grid-cols-3" : "grid-cols-2"
                }`}
              >
                <Stat label="Color" value={color.toUpperCase()} />
                {kcal > 0 ? <Stat label="Kcal" value={String(kcal)} /> : null}
                <Stat label="Precio" value={money(price)} />
              </dl>
            </div>
          </div>

          {/* Controles */}
          <div className="order-2">
            {/* 1. Tamaño. Con un solo vaso no hay nada que elegir: se dice cuál es. */}
            <StepTitle n={1} label="Tamaño" />
            {vasos.length > 1 ? (
              <div
                className={`grid gap-2 ${vasos.length > 2 ? "grid-cols-3" : "grid-cols-2"}`}
                role="radiogroup"
                aria-label="Tamaño del vaso"
              >
                {vasos.map((s) => {
                  const on = size?.id === s.id;
                  const p = builderPrice(
                    chosen.length,
                    pricing,
                    builder,
                    builderSizePrice(s.id, pricing, sizes) ?? 0,
                  );
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setSizeId(s.id)}
                      className={`rounded-2xl border-[1.5px] px-3 py-3 text-left transition-colors duration-150 ${
                        on
                          ? "border-paper bg-paper text-ink"
                          : "border-paper/25 text-paper/80 hover:border-paper"
                      }`}
                    >
                      <span className="block text-[0.95rem] font-semibold leading-tight">
                        {s.label}
                      </span>
                      <span className={`u-mono block ${on ? "text-ink/55" : "text-paper/45"}`}>
                        {s.volume}
                      </span>
                      <span className={`u-mono mt-1 block ${on ? "text-ink" : "text-paper/70"}`}>
                        {money(p)}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : size ? (
              <p className="u-mono text-paper/70">
                {size.label} · {size.volume}
              </p>
            ) : null}

            {/* 2. Base */}
            <StepTitle n={2} label="Base" className="mt-8" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {builderBases.map((b) => (
                <button
                  key={b.name}
                  type="button"
                  onClick={() => setBaseName(b.name)}
                  aria-pressed={base.name === b.name}
                  className={`rounded-2xl border-[1.5px] px-3 py-3 text-left text-[0.8rem] leading-tight transition-colors duration-150 ${
                    base.name === b.name
                      ? "border-paper bg-paper text-ink"
                      : "border-paper/25 text-paper/75 hover:border-paper"
                  }`}
                >
                  <span
                    className="mb-1.5 block h-3 w-3 rounded-full"
                    style={{ background: b.color }}
                  />
                  {b.name}
                </button>
              ))}
            </div>

            <div className="mt-8 flex items-baseline justify-between">
              <StepTitle n={3} label={`Ingredientes · hasta ${MAX}`} className="mb-0" />
              {/* El color vive aquí también: al elegir, la preview puede quedar fuera de pantalla */}
              <p className="u-mono flex items-center gap-2 text-paper/50">
                <span
                  className="inline-block h-3 w-3 rounded-full border border-paper/40 transition-colors duration-200"
                  style={{ background: color }}
                />
                {picked.length} de {MAX}
              </p>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {ingredientList.visible.map((ing) => {
                const on = picked.includes(ing.name);
                const full = picked.length >= MAX && !on;
                return (
                  <button
                    key={ing.name}
                    type="button"
                    onClick={() => toggle(ing.name)}
                    aria-pressed={on}
                    disabled={full}
                    className={`flex items-center gap-2 rounded-full border-[1.5px] px-3.5 py-2.5 text-[0.85rem] transition-[color,background-color,border-color,transform] duration-150 active:scale-95 ${
                      on
                        ? "border-paper bg-paper text-ink"
                        : full
                          ? "cursor-not-allowed border-paper/12 text-paper/25"
                          : "border-paper/25 text-paper/80 hover:border-paper"
                    }`}
                  >
                    <span className="h-3 w-3 rounded-full" style={{ background: ing.color }} />
                    {ing.name}
                  </button>
                );
              })}
              {ingredientList.collapsible ? (
                <MoreChip
                  expanded={ingredientList.expanded}
                  hidden={ingredientList.hidden}
                  onClick={ingredientList.toggle}
                />
              ) : null}
            </div>

            {/* Lo que cuesta pasarse de los incluidos, dicho antes de que pase. */}
            {pricing.builder.perExtra > 0 && MAX > builder.included ? (
              <p className="u-mono mt-3 text-paper/40">
                {builder.included > 0
                  ? `Hasta ${builder.included} van en el precio · `
                  : ""}
                +{money(pricing.builder.perExtra)} por cada ingrediente de más
              </p>
            ) : null}

            {offerToppings ? (
              <>
                <div className="mt-8 flex items-baseline justify-between">
                  <StepTitle n={4} label="Adicionales, dentro del blend" className="mb-0" />
                  {extras.length > 0 ? (
                    <p className="u-mono text-paper/50">+{money(extrasTotal)}</p>
                  ) : null}
                </div>
                <Chips list={toppingList} chosen={extras} onToggle={toggleExtra} />
              </>
            ) : null}

            {sides.length > 0 ? (
              <>
                <div className="mt-8 flex items-baseline justify-between">
                  <StepTitle n={offerToppings ? 5 : 4} label="Extras, van aparte" className="mb-0" />
                  {sidesTotal > 0 ? (
                    <p className="u-mono text-paper/50">+{money(sidesTotal)}</p>
                  ) : null}
                </div>
                <Chips list={sideList} chosen={apart} onToggle={toggleApart} />
              </>
            ) : null}

            {/* Antes de agregar, lo que se lleva: que no haya sorpresas en la barra. */}
            <p className="mt-8 text-[0.9rem] text-paper/75" aria-live="polite">
              {picked.length > 0 ? summary : "Elige al menos un ingrediente para tu blend."}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={picked.length === 0 || !size}
                onClick={(e) => {
                  flyToCart(e.currentTarget, color);
                  add({
                    productId: "custom",
                    keySuffix: `${size?.id ?? ""}-${base.name}-${picked.join("+")}`,
                    name,
                    color,
                    basePrice,
                    options,
                    custom: [base.name, ...picked],
                  });
                  for (const t of pickedSides) add({ ...sideLine(t), quiet: true });
                }}
                className="btn btn-mango btn-lg flex-1 whitespace-nowrap sm:flex-none disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span
                  className="h-3.5 w-3.5 rounded-full border border-white/60 transition-colors duration-200"
                  style={{ background: color }}
                  aria-hidden="true"
                />
                Agregar · {money(price + sidesTotal)}
              </button>
              <button
                type="button"
                onClick={reset}
                className="btn btn-ghost flex-1 whitespace-nowrap border-paper/30 text-paper/80 hover:bg-paper/10 sm:flex-none"
              >
                Empezar de nuevo
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Adicionales o extras: chips que se prenden y se apagan, con su precio. */
function Chips({
  list,
  chosen,
  onToggle,
}: {
  list: ReturnType<typeof useCollapsed<Topping>>;
  chosen: string[];
  onToggle: (name: string) => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {list.visible.map((t) => {
        const on = chosen.includes(t.name);
        return (
          <button
            key={t.name}
            type="button"
            onClick={() => onToggle(t.name)}
            aria-pressed={on}
            className={`rounded-full border-[1.5px] px-3.5 py-2.5 text-[0.85rem] transition-[color,background-color,border-color,transform] duration-150 active:scale-95 ${
              on ? "border-paper bg-paper text-ink" : "border-paper/25 text-paper/80 hover:border-paper"
            }`}
          >
            {t.name}{" "}
            <span className={on ? "text-ink/45" : "text-paper/40"}>+{money(t.price)}</span>
          </button>
        );
      })}
      {list.collapsible ? (
        <MoreChip expanded={list.expanded} hidden={list.hidden} onClick={list.toggle} />
      ) : null}
    </div>
  );
}

/** Título de cada paso: el número dice el orden en que se arma. */
function StepTitle({ n, label, className = "" }: { n: number; label: string; className?: string }) {
  return (
    <p className={`u-mono mb-3 flex items-center gap-2 text-paper/50 ${className}`}>
      <span className="grid h-5 w-5 place-items-center rounded-full border border-paper/40 text-[0.65rem] text-paper/80">
        {n}
      </span>
      {label}
    </p>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="u-mono text-paper/40">{label}</dt>
      <dd className="u-mono mt-1 text-[0.72rem] text-paper">{value}</dd>
    </div>
  );
}
