"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import VesselArt from "./VesselArt";
import { useCart } from "./CartProvider";
import {
  MAX_QTY,
  SWEETNESS,
  defaultOptions,
  money,
  dayPrice,
  priceOf,
  productDiscount,
  salePrice,
  sideLine,
  sizeNames,
  extraPrice,
  extrasFor,
  sizesFor,
  toppingPrice,
  unitPrice,
  type LineOptions,
} from "@/lib/cart";
import DiscountTag from "./DiscountTag";
import { useSite } from "./SiteProvider";
import { useCollapsed } from "./useCollapsed";
import type { Topping } from "@/lib/site";

/**
 * Hoja de personalización. Sirve para agregar y para editar una línea que ya
 * está en el carrito: se abre desde el menú o desde el propio carrito.
 */
export default function ProductSheet() {
  const { sheet, closeSheet, add, replaceLine, lineByKey } = useCart();
  const site = useSite();
  const { toppings, sides, builderBases } = site;
  const product = sheet?.product ?? null;
  const editing = sheet?.lineKey ? lineByKey(sheet.lineKey) : undefined;

  // Sólo los tamaños en que se vende esta bebida (los que tienen precio).
  const productSizes = product ? sizesFor(product, site) : [];
  const firstSize = productSizes[0]?.id ?? "";

  const offer = sheet?.offer;
  // Al editar una del día desde el carrito la hoja se abre sin la oferta: se
  // reconoce por la línea, o enseñaría el precio completo.
  const daily = (editing?.keySuffix ?? offer?.keySuffix) === "dia";
  const dayAt = (sizeId: string) =>
    daily && product ? dayPrice(product, site.dailyOffer[product.id], sizeId, site) : null;
  // Abre en el primer tamaño que tenga la oferta, que puede no ser el pequeño.
  const offeredSize = productSizes.find((s) => dayAt(s.id) !== null)?.id;

  // El equipo puede quedarse sin bases o sin tamaños; la hoja no debe romperse.
  const blank = defaultOptions(builderBases[0]?.name ?? "", firstSize);

  const [options, setOptions] = useState<LineOptions>(blank);
  const [qty, setQty] = useState(1);
  // Los extras van aparte: cada uno entra al carrito como su propia línea.
  const [picked, setPicked] = useState<string[]>([]);

  // Al abrir: opciones de la línea que se edita, o valores por defecto. Si la
  // línea traía un tamaño que esta bebida ya no vende, pasa al primero que sí.
  useEffect(() => {
    if (!product) return;
    const start = editing?.options ?? { ...blank, size: sheet?.size ?? offeredSize ?? blank.size };
    setOptions(
      productSizes.some((s) => s.id === start.size) ? start : { ...start, size: firstSize },
    );
    setQty(editing?.qty ?? 1);
    setPicked([]);
    // La identidad de la hoja es el producto y la línea, no el objeto `editing`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id, sheet?.lineKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeSheet();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [closeSheet]);

  /*
   * El precio depende del vaso, así que se recalcula cada vez que se cambia el
   * tamaño; no se puede fijar al abrir la hoja.
   *
   * La oferta del día y el descuento son de unos tamaños, no siempre de todos:
   * en el que no tenga oferta manda su descuento, y si tampoco, su precio normal.
   */
  const priceAt = (sizeId: string) =>
    product ? (dayAt(sizeId) ?? salePrice(product, sizeId, site).price) : 0;
  const onOffer = dayAt(options.size) !== null;
  const discount =
    product && !onOffer ? salePrice(product, options.size, site).discount : null;
  const basePrice = priceAt(options.size);
  const offerLabel = onOffer ? "Precio del día" : undefined;
  const listPrice =
    product && (onOffer || discount) ? priceOf(product, options.size, site) : undefined;
  // Rebajada, pero no en el tamaño que se tiene elegido: se dice en cuál.
  const elsewhere =
    !product || onOffer || discount
      ? null
      : offeredSize
        ? `El precio del día es en ${sizeNames(productSizes.filter((s) => dayAt(s.id) !== null))}.`
        : productDiscount(product, site)
          ? `Tiene ${productDiscount(product, site)!.discount.percent} % de descuento en ${sizeNames(productDiscount(product, site)!.sizes)}.`
          : null;
  const unit = useMemo(
    () => unitPrice(basePrice, options, extrasFor(toppings, discount)),
    [basePrice, options, toppings, discount],
  );

  // Con muchos toppings la hoja se alargaba: primeros seis y «+N más».
  // Va antes del `return null`: los hooks tienen que correr en cada render,
  // también con la hoja cerrada, o React se pierde al abrirla.
  const isExtra = useCallback((t: Topping) => options.extras.includes(t.name), [options.extras]);
  const toppingList = useCollapsed(toppings, isExtra, 6);
  const isPicked = useCallback((t: Topping) => picked.includes(t.name), [picked]);
  const sideList = useCollapsed(sides, isPicked, 6);

  if (!product) return null;

  const set = <K extends keyof LineOptions>(k: K, v: LineOptions[K]) =>
    setOptions((o) => ({ ...o, [k]: v }));

  const toggleExtra = (name: string) =>
    setOptions((o) => ({
      ...o,
      extras: o.extras.includes(name) ? o.extras.filter((n) => n !== name) : [...o.extras, name],
    }));

  const pickedSides = sides.filter((t) => picked.includes(t.name));
  const sidesTotal = pickedSides.reduce((n, t) => n + t.price, 0);
  const addOns = options.extras.reduce(
    (n, e) => n + extraPrice(toppingPrice(e, toppings), discount),
    0,
  );

  // Del 86 % para el vaso más pequeño al 100 % para el más grande.
  const sizeAt = productSizes.findIndex((s) => s.id === options.size);
  const vesselScale =
    productSizes.length > 1 && sizeAt >= 0
      ? 0.86 + (0.14 * sizeAt) / (productSizes.length - 1)
      : 1;

  const save = () => {
    const input = {
      productId: product.id,
      name: product.name,
      color: product.color,
      basePrice,
      listPrice,
      offerLabel,
      // Sin esto, personalizar la bebida del día la fusionaría con la misma
      // bebida a precio de lista y el servidor le cobraría el precio completo.
      keySuffix: editing?.keySuffix ?? offer?.keySuffix,
      qty,
      options,
    };
    if (editing) replaceLine(editing.key, input);
    else {
      add(input);
      for (const t of pickedSides) add({ ...sideLine(t), quiet: true });
    }
    closeSheet();
  };

  return (
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label={product.name}>
      <button
        type="button"
        onClick={closeSheet}
        className="fade-in absolute inset-0 bg-ink/50 backdrop-blur-sm"
        aria-label="Cerrar"
      />

      <div className="sheet-in absolute inset-x-0 bottom-0 flex max-h-[92svh] flex-col overflow-hidden rounded-t-[32px] border-t-[1.5px] border-ink bg-paper ancha:inset-0 ancha:inset-x-4 ancha:m-auto ancha:h-fit ancha:max-h-[92svh] ancha:max-w-3xl ancha:rounded-[32px] ancha:border-[1.5px] ancha:shadow-[8px_10px_0_0_var(--color-ink)] ancha:lg:max-w-4xl bajita:max-h-[100svh] ancha:bajita:max-w-[min(48rem,100%-2*max(1rem,env(safe-area-inset-left),env(safe-area-inset-right)))] ancha:bajita:rounded-[20px]">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b-[1.5px] border-ink/10 px-5 py-2 ancha:py-3 bajita:py-1">
          {/* El nombre va aquí también: en el teléfono la bebida se desliza con las
              opciones y esto es lo que dice qué se está armando. */}
          <p className="flex min-w-0 items-baseline gap-2.5">
            <span className="u-mono shrink-0 text-ink/45">{editing ? "Editar" : "Personalizar"}</span>
            <span className="truncate text-[0.9rem] font-medium ancha:hidden">{product.name}</span>
          </p>
          <button
            type="button"
            onClick={closeSheet}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-[1.5px] border-ink"
            aria-label="Cerrar"
          >
            <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true">
              <path
                d="M1 1l12 12M13 1L1 13"
                stroke="#1B0B2E"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        {/* En tablet y PC la bebida se queda quieta a la izquierda y sólo se desliza
            lo que se elige. En el teléfono se desliza todo junto: con la bebida
            fija arriba, un descuento o la letra grande la hacían tan alta que a
            las opciones les quedaba una franja. */}
        <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain ancha:grid ancha:grid-cols-[0.85fr_1.15fr] ancha:grid-rows-[minmax(0,1fr)] ancha:overflow-hidden ancha:libro:grid-cols-2">
          <div className="flex items-center gap-4 border-b-[1.5px] border-ink/10 px-5 py-4 ancha:min-h-0 ancha:flex-col ancha:items-stretch ancha:gap-5 ancha:[justify-content:safe_center] ancha:overflow-y-auto ancha:border-b-0 ancha:border-r-[1.5px] ancha:p-7 bajita:gap-3 bajita:p-4">
            {/* En PC la foto se queda con el alto que deje el texto, hasta 26rem: si
                midiera siempre lo mismo, en una pantalla bajita no cabrían los dos
                y el vaso salía cortado por arriba. */}
            <div
              className="stand w-[7.5rem] shrink-0 max-[359px]:w-[6rem] ancha:min-h-[9rem] ancha:w-full ancha:shrink ancha:basis-[26rem] ancha:bajita:min-h-[7rem]"
              style={{ filter: "drop-shadow(4px 6px 0 rgba(27,11,46,0.10))" }}
            >
              {/* El vaso crece con el tamaño que se elige. */}
              <div
                className="origin-bottom transition-transform ancha:flex ancha:h-full ancha:justify-center duration-200 ease-[var(--ease-pop)]"
                style={{ transform: `scale(${vesselScale})` }}
              >
                <VesselArt
                  uid={`sheet-${product.id}`}
                  vessel={product.vessel}
                  color={product.color}
                  ingredients={product.ingredients}
                  media={product.media}
                  mediaScale={product.mediaScale}
                  sizes="(max-width: 639px) 120px, 310px"
                  eager
                  preview
                  className="h-auto w-full ancha:h-full ancha:w-auto"
                  alt={product.name}
                />
              </div>
            </div>

            <div className="min-w-0 flex-1 ancha:flex-none">
              {offerLabel ? (
                <span className="sticker mb-2" style={{ background: "#8FD14F" }}>
                  {offerLabel}
                </span>
              ) : discount ? (
                <span className="mb-2 inline-block">
                  <DiscountTag discount={discount} named />
                </span>
              ) : null}
              <h3 className="u-display text-[1.6rem] ancha:text-4xl ancha:bajita:text-[1.6rem]">{product.name}</h3>
              <p className="mt-1.5 line-clamp-2 text-[0.88rem] leading-snug text-ink/65 ancha:mt-2 ancha:line-clamp-none ancha:text-base ancha:leading-relaxed">
                {product.tagline}
              </p>
              {listPrice && listPrice > basePrice ? (
                <p className="u-mono mt-2 text-ink/45">
                  {money(basePrice)}{" "}
                  <s className="text-ink/45">{money(listPrice)}</s>
                </p>
              ) : null}
              {elsewhere ? (
                <p className="mt-1.5 text-[0.88rem] leading-snug text-matcha-deep">{elsewhere}</p>
              ) : null}
              {discount ? (
                <p className="mt-1.5 text-[0.85rem] leading-snug text-matcha-deep">
                  {discount.withExtras
                    ? "El descuento también rebaja los adicionales."
                    : "El descuento es sobre la bebida; los adicionales van a su precio."}
                </p>
              ) : null}
              {/* Por posición: hay bebidas con ingredientes repetidos. Las que no
                  tienen nombre no dicen nada aquí. */}
              <div className="mt-4 hidden flex-wrap gap-1.5 ancha:flex">
                {product.ingredients.map((ing, i) =>
                  ing.name.trim() ? (
                    <span
                      key={i}
                      className="flex items-center gap-1.5 rounded-full border-[1.5px] border-ink/15 px-2.5 py-1 text-[0.8rem] text-ink/70"
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: ing.color }} />
                      {ing.name}
                    </span>
                  ) : null,
                )}
              </div>
            </div>
          </div>

          <div className="p-5 ancha:min-h-0 ancha:overflow-y-auto ancha:overscroll-contain ancha:p-7 bajita:p-4">
            {/* Con un solo tamaño no hay nada que elegir (crispetas, combos…). */}
            {productSizes.length > 1 ? (
              <Field label="Tamaño">
                <div className="grid grid-cols-2 gap-2">
                  {productSizes.map((s) => (
                    <Choice
                      key={s.id}
                      active={options.size === s.id}
                      onClick={() => set("size", s.id)}
                    >
                      {s.label} · {s.volume}
                      {/* Cada vaso enseña lo que cuesta, no un recargo: es el
                          precio lo que cambia, no un extra que se suma. */}
                      <span className="u-mono mt-0.5 flex flex-wrap gap-x-1.5 opacity-70">
                        {money(priceAt(s.id))}
                        {priceAt(s.id) < priceOf(product, s.id, site) ? (
                          <s className="opacity-70">{money(priceOf(product, s.id, site))}</s>
                        ) : null}
                      </span>
                    </Choice>
                  ))}
                </div>
              </Field>
            ) : null}

            <Field label="Base">
              <div className="grid grid-cols-2 gap-2">
                {builderBases.map((b) => (
                  <Choice
                    key={b.name}
                    active={options.base === b.name}
                    onClick={() => set("base", b.name)}
                  >
                    <span
                      className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle"
                      style={{ background: b.color }}
                    />
                    {b.name}
                  </Choice>
                ))}
              </div>
            </Field>

            <Field label="Dulzor">
              <div className="grid grid-cols-3 gap-2">
                {SWEETNESS.map((s) => (
                  <Choice
                    key={s.id}
                    active={options.sweet === s.id}
                    onClick={() => set("sweet", s.id)}
                  >
                    {s.label}
                  </Choice>
                ))}
              </div>
            </Field>

            {toppings.length > 0 ? (
              <Field label="Adicionales" hint="Se le echan a tu bebida.">
                <div className="flex flex-wrap gap-2">
                  {toppingList.visible.map((t) => (
                    <Choice
                      key={t.name}
                      active={options.extras.includes(t.name)}
                      onClick={() => toggleExtra(t.name)}
                    >
                      {t.name}{" "}
                      <span className="opacity-60">+{money(extraPrice(t.price, discount))}</span>
                      {discount?.withExtras ? (
                        <s className="ml-1.5 opacity-60">{money(t.price)}</s>
                      ) : null}
                    </Choice>
                  ))}
                  {toppingList.collapsible ? (
                    <button
                      type="button"
                      onClick={toppingList.toggle}
                      aria-expanded={toppingList.expanded}
                      className="u-mono min-h-11 rounded-full border-[1.5px] border-dashed border-ink/25 px-3.5 text-ink/50 transition-colors hover:border-ink hover:text-ink"
                    >
                      {toppingList.expanded ? "Ver menos" : `+${toppingList.hidden} más`}
                    </button>
                  ) : null}
                </div>
              </Field>
            ) : null}

            <Field label="Notas para la barra">
              <textarea
                value={options.note}
                onChange={(e) => set("note", e.target.value)}
                rows={2}
                maxLength={140}
                placeholder="Sin miel, extra frío, alergia a la nuez…"
                /* 16 px: por debajo de eso, iOS hace zoom al enfocar */
                className="w-full resize-none rounded-2xl border-[1.5px] border-ink/20 bg-white px-4 py-3 text-base outline-none placeholder:text-ink/30 focus:border-ink"
              />
            </Field>

            {/* En su propia caja: que se vea que no es parte de la bebida. Al
                editar una bebida no salen, ya son otra línea del carrito. */}
            {!editing && sides.length > 0 ? (
              <div className="mt-6 rounded-[22px] border-[1.5px] border-ink/15 bg-paper-2 p-4">
                <Field label="Extras" hint="Van aparte, no dentro de la bebida.">
                  <div className="flex flex-wrap gap-2">
                    {sideList.visible.map((t) => (
                      <Choice
                        key={t.name}
                        active={picked.includes(t.name)}
                        onClick={() =>
                          setPicked((p) =>
                            p.includes(t.name) ? p.filter((n) => n !== t.name) : [...p, t.name],
                          )
                        }
                      >
                        {t.name} <span className="opacity-60">+{money(t.price)}</span>
                      </Choice>
                    ))}
                    {sideList.collapsible ? (
                      <button
                        type="button"
                        onClick={sideList.toggle}
                        aria-expanded={sideList.expanded}
                        className="u-mono min-h-11 rounded-full border-[1.5px] border-dashed border-ink/25 px-3.5 text-ink/50 transition-colors hover:border-ink hover:text-ink"
                      >
                        {sideList.expanded ? "Ver menos" : `+${sideList.hidden} más`}
                      </button>
                    ) : null}
                  </div>
                </Field>
              </div>
            ) : null}

            {options.extras.length > 0 || sidesTotal > 0 ? (
              <p className="mt-4 text-[0.9rem] text-ink/65">
                {[
                  `Bebida ${money(basePrice)}`,
                  options.extras.length > 0 ? `adicionales ${money(addOns)}` : null,
                  sidesTotal > 0 ? `extras ${money(sidesTotal)}` : null,
                ]
                  .filter(Boolean)
                  .join(" + ")}
              </p>
            ) : null}
          </div>
        </div>

        {/* Acción siempre visible: en móvil el pulgar no debe buscarla */}
        <div className="shrink-0 border-t-[1.5px] border-ink/12 bg-white px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ancha:px-7 ancha:py-4 bajita:pt-2 bajita:pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {/* `flex-wrap`: con la letra grande el precio se salía del botón; si no
              caben lado a lado, el botón baja a su propia línea. */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex shrink-0 items-center gap-1 rounded-full border-[1.5px] border-ink p-1">
              <Step onClick={() => setQty((q) => Math.max(1, q - 1))} label="Quitar uno">
                −
              </Step>
              <span className="u-mono w-7 text-center text-sm">{qty}</span>
              <Step onClick={() => setQty((q) => Math.min(MAX_QTY, q + 1))} label="Agregar uno">
                +
              </Step>
            </div>
            {/* Dos piezas separadas, no un texto: en un teléfono de 390 px
                «Agregar · $ 17.900» se partía en dos líneas a mitad del precio. */}
            <button
              type="button"
              onClick={save}
              className="btn btn-mango min-w-max flex-1 justify-between px-4 max-[359px]:px-3 max-[359px]:text-[0.85rem] ancha:px-6"
            >
              <span>{editing ? "Guardar" : "Agregar"}</span>
              <span className="whitespace-nowrap">{money(unit * qty + sidesTotal)}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-6 first:mt-0">
      <p className="mb-2.5">
        <span className="u-mono text-ink/45">{label}</span>
        {hint ? <span className="ml-2 text-[0.85rem] text-ink/60">{hint}</span> : null}
      </p>
      {children}
    </div>
  );
}

function Choice({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-11 rounded-2xl border-[1.5px] px-3.5 py-2.5 text-left text-[0.85rem] transition-colors ${
        active ? "border-ink bg-ink text-paper" : "border-ink/20 bg-white text-ink hover:border-ink"
      }`}
    >
      {children}
    </button>
  );
}

function Step({
  onClick,
  label,
  children,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="grid h-9 w-9 place-items-center rounded-full text-lg transition-colors hover:bg-ink hover:text-paper min-[360px]:h-10 min-[360px]:w-10"
    >
      {children}
    </button>
  );
}
