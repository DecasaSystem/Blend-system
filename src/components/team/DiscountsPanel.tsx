"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CupLoader } from "@/components/CupLoader";
import VesselArt from "../VesselArt";
import DiscountTag from "../DiscountTag";
import PanelHead from "./PanelHead";
import { reloadIfStale } from "./useOrders";
import { useSite } from "../SiteProvider";
import { deleteDiscount, saveDiscount, setDiscountActive } from "@/actions/discounts";
import { fromPrice, money, sizeNames, sizePrice, sizesFor } from "@/lib/cart";
import {
  cut,
  discountFor,
  DISCOUNT_NAME_MAX,
  PERCENT,
  percentLabel,
  type Discount,
} from "@/lib/discounts";
import type { Product, Size } from "@/lib/content";
import { normalize } from "@/lib/search";

/**
 * Descuentos: se crea un porcentaje una vez y se le marcan los productos que
 * se quieran.
 *
 * Guardar es publicar: no hay borrador aparte. Por eso el formulario enseña al
 * lado cómo queda en la tienda antes de guardar, y cada uno tiene su
 * interruptor para quitarlo sin borrarlo.
 */

const BLANK: Discount = {
  id: "",
  name: "",
  percent: 15,
  withExtras: false,
  productIds: [],
  sizeIds: [],
  active: true,
};

const QUICK = [10, 15, 20, 25, 30, 50];

const plural = (n: number) => (n === 1 ? "1 producto" : `${n} productos`);

export default function DiscountsPanel() {
  const site = useSite();
  const [list, setList] = useState(site.discounts);
  useEffect(() => setList(site.discounts), [site.discounts]);

  const [editing, setEditing] = useState<Discount | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  /** Todas las acciones devuelven la lista ya cambiada, o por qué no se pudo. */
  const run = (action: () => ReturnType<typeof saveDiscount>, done: string, after?: () => void) => {
    setError(null);
    start(async () => {
      try {
        const res = await action();
        if ("error" in res) return setError(res.error);
        setList(res.discounts);
        setFlash(done);
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setFlash(null), 3500);
        after?.();
      } catch (e) {
        if (reloadIfStale(e)) return;
        setError("No se pudo guardar. Revisa la conexión y vuelve a intentarlo.");
      }
    });
  };

  const open = (d: Discount) => {
    setError(null);
    setFlash(null);
    setEditing(d);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  if (editing) {
    return (
      <Editor
        key={editing.id || "nuevo"}
        initial={editing}
        others={list.filter((d) => d.id !== editing.id)}
        pending={pending}
        error={error}
        onCancel={() => {
          setError(null);
          setEditing(null);
        }}
        onSave={(d) =>
          run(
            () => saveDiscount(d),
            d.active ? "Guardado. La tienda ya lo muestra." : "Guardado y apagado.",
            () => setEditing(null),
          )
        }
      />
    );
  }

  return (
    <div className="view-in">
      <PanelHead
        title="Descuentos"
        action={
          list.length > 0 ? (
            <button type="button" onClick={() => open(BLANK)} className="btn btn-mango">
              Crear descuento
            </button>
          ) : null
        }
      >
        Crea un porcentaje y elige a qué productos se lo pones. Sale en la portada y en el menú
        apenas lo guardas.
      </PanelHead>

      <p aria-live="polite" className="mt-3 min-h-6 font-medium">
        {error ? (
          <span className="text-mango-deep">{error}</span>
        ) : flash ? (
          <span className="text-matcha-deep">{flash}</span>
        ) : null}
      </p>

      {list.length === 0 ? (
        <FirstTime onCreate={() => open(BLANK)} />
      ) : (
        <ul className="mt-2 grid gap-3 xl:grid-cols-2">
          {list.map((d) => (
            <Ticket
              key={d.id}
              discount={d}
              products={site.products}
              sizes={site.sizes}
              pending={pending}
              onEdit={() => open(d)}
              onToggle={() =>
                run(
                  () => setDiscountActive(d.id, !d.active),
                  d.active
                    ? `«${d.name}» apagado. La tienda volvió al precio normal.`
                    : `«${d.name}» encendido. La tienda ya lo muestra.`,
                )
              }
              onDelete={() => {
                if (!confirm(`¿Borrar «${d.name}»? Esos productos vuelven a su precio normal.`)) return;
                run(() => deleteDiscount(d.id), `«${d.name}» borrado.`);
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Sin ninguno creado: qué es esto y por dónde se empieza. */
function FirstTime({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="mt-3 grid gap-8 rounded-[26px] border-[1.5px] border-ink bg-white p-6 sm:p-9 lg:grid-cols-[auto_1fr] lg:items-center lg:gap-12">
      <p
        aria-hidden="true"
        className="whitespace-nowrap text-[clamp(5rem,20vw,9rem)] font-semibold leading-[0.85] tracking-[-0.06em] text-mango"
        style={{ textShadow: "4px 5px 0 var(--color-ink)" }}
      >
        −15<span className="text-[0.55em]">%</span>
      </p>
      <div>
        <h2 className="u-display text-[1.7rem]">Todavía no hay descuentos</h2>
        <ol className="mt-4 grid list-decimal gap-1.5 pl-5 leading-snug text-ink/75 marker:font-semibold marker:text-ink">
          <li>Pon el porcentaje.</li>
          <li>Elige si es para todas las medidas del vaso o sólo para algunas.</li>
          <li>Di si rebaja sólo la bebida o también sus adicionales.</li>
          <li>Marca los productos. Puedes usar el mismo descuento en todos los que quieras.</li>
        </ol>
        <button type="button" onClick={onCreate} className="btn btn-mango mt-6">
          Crear descuento
        </button>
      </div>
    </div>
  );
}

/** Un descuento guardado, como un cupón: el porcentaje a la izquierda del corte. */
function Ticket({
  discount: d,
  products,
  sizes,
  pending,
  onEdit,
  onToggle,
  onDelete,
}: {
  discount: Discount;
  products: Product[];
  sizes: Size[];
  pending: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const chosen = products.filter((p) => d.productIds.includes(p.id));
  const only = sizes.filter((s) => d.sizeIds.includes(s.id));
  return (
    <li className="stamp-in flex overflow-hidden rounded-[22px] border-[1.5px] border-ink bg-white">
      <div
        className={`grid w-[5.25rem] shrink-0 place-items-center border-r-[2.5px] border-dashed border-ink transition-colors duration-200 sm:w-32 ${
          d.active ? "bg-mango" : "bg-ink/8 text-ink/65"
        }`}
      >
        <p className="text-[1.75rem] font-semibold leading-none tracking-[-0.05em] sm:text-[2.6rem]">
          {percentLabel(d).replace(" ", "")}
        </p>
      </div>

      <div className="min-w-0 flex-1 p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="u-display min-w-0 break-words text-[1.3rem] leading-tight">{d.name}</h2>
          <div className="flex shrink-0 pl-1.5 max-sm:hidden" aria-hidden="true">
            {chosen.slice(0, 5).map((p) => (
              <Thumb key={p.id} p={p} uid={`t-${d.id}`} className="-ml-1.5 h-10 w-10" />
            ))}
            {chosen.length > 5 ? (
              <span className="-ml-1.5 grid h-10 min-w-10 place-items-center rounded-full border-[1.5px] border-ink bg-ink px-1.5 text-[0.8rem] font-semibold text-paper">
                +{chosen.length - 5}
              </span>
            ) : null}
          </div>
        </div>
        <p className="mt-1 leading-snug text-ink/70">
          {chosen.length === 0
            ? "Ninguno de sus productos sigue en el menú."
            : d.sizeIds.length > 0 && only.length === 0
              ? "La medida del vaso que tenía ya no existe. Edítalo para elegir otra."
              : `${plural(chosen.length)}, ${only.length > 0 ? `sólo en ${sizeNames(only)}` : "en todas las medidas"}. ${
                d.withExtras ? "También rebaja los adicionales." : "Los adicionales van completos."
              }`}
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Switch
            on={d.active}
            disabled={pending}
            onClick={onToggle}
            label={`${d.active ? "Apagar" : "Encender"} «${d.name}»`}
          />
          <div className="flex gap-1.5 max-sm:-ml-3">
            <button
              type="button"
              onClick={onDelete}
              disabled={pending}
              className="min-h-11 rounded-full px-3 font-medium text-ink/70 hover:text-mango-deep disabled:opacity-50"
            >
              Borrar
            </button>
            <button type="button" onClick={onEdit} className="btn btn-sm btn-paper">
              Editar
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}

function Thumb({ p, uid, className }: { p: Product; uid: string; className: string }) {
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full border-[1.5px] border-ink bg-paper-2 ${className}`}
    >
      <VesselArt
        uid={`${uid}-${p.id}`}
        vessel={p.vessel}
        color={p.color}
        ingredients={p.ingredients}
        media={p.media}
        mediaScale={p.mediaScale}
        sizes="48px"
        className="h-[88%] w-auto"
        alt=""
      />
    </span>
  );
}

function Switch({
  on,
  onClick,
  label,
  disabled,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-11 shrink-0 items-center gap-2 text-[0.9rem] font-medium disabled:opacity-60"
    >
      {on ? "Encendido" : "Apagado"}
      <span
        className={`flex h-7 w-12 items-center rounded-full border-[1.5px] border-ink px-[3px] transition-colors duration-150 ${
          on ? "bg-matcha" : "bg-white"
        }`}
        aria-hidden="true"
      >
        <span
          className={`h-[1.15rem] w-[1.15rem] rounded-full bg-ink transition-transform duration-150 ease-[var(--ease-pop)] ${
            on ? "translate-x-[1.2rem]" : ""
          }`}
        />
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------
   Crear o editar
------------------------------------------------------------------ */

function Editor({
  initial,
  others,
  pending,
  error,
  onSave,
  onCancel,
}: {
  initial: Discount;
  others: Discount[];
  pending: boolean;
  error: string | null;
  onSave: (d: Discount) => void;
  onCancel: () => void;
}) {
  const site = useSite();
  const { products, categories, toppings, dailyIds, sizes } = site;
  // Las medidas que ya no existen no vuelven al guardar.
  const [d, setD] = useState(() => ({
    ...initial,
    sizeIds: initial.sizeIds.filter((id) => sizes.some((s) => s.id === id)),
  }));
  // Aparte de la lista: «sólo algunas» sin ninguna marcada no puede significar todas.
  const [some, setSome] = useState(initial.sizeIds.length > 0);
  // Aparte del número para poder borrar el campo y escribir otro.
  const [typed, setTyped] = useState(String(initial.percent));
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("todo");
  const set = (patch: Partial<Discount>) => setD((x) => ({ ...x, ...patch }));

  const setPercent = (text: string) => {
    const digits = text.replace(/\D/g, "").slice(0, 2);
    setTyped(digits);
    set({ percent: Number(digits) });
  };
  const validPercent = d.percent >= PERCENT.min && d.percent <= PERCENT.max;
  const percent = validPercent ? d.percent : 0;

  // Los que se venden: uno sin precio no tiene nada que rebajar.
  const sellable = useMemo(
    () => products.filter((p) => fromPrice(p, site) > 0),
    [products, site],
  );
  /** Las medidas de esa bebida que baja este descuento. */
  const cutSizes = (p: Product) =>
    sizesFor(p, site).filter((s) => !some || d.sizeIds.includes(s.id));
  const priceIn = (p: Product, s: Size) => sizePrice(p, s.id, site) ?? 0;
  const chosen = sellable.filter((p) => d.productIds.includes(p.id));
  const q = normalize(query.trim());
  const shown = sellable.filter(
    (p) => (cat === "todo" || p.category === cat) && (!q || normalize(p.name).includes(q)),
  );
  const allShown = shown.length > 0 && shown.every((p) => d.productIds.includes(p.id));

  const toggle = (id: string) =>
    set({
      productIds: d.productIds.includes(id)
        ? d.productIds.filter((x) => x !== id)
        : [...d.productIds, id],
    });
  const toggleShown = () => {
    const ids = shown.map((p) => p.id);
    set({
      productIds: allShown
        ? d.productIds.filter((x) => !ids.includes(x))
        : [...new Set([...d.productIds, ...ids])],
    });
  };

  // El ejemplo va con un producto de verdad y un adicional de verdad.
  const fits = (p: Product) => cutSizes(p).length > 0;
  const example =
    chosen.find((p) => fits(p) && !noteFor(p)) ?? chosen.find(fits) ?? sellable.find(fits) ?? sellable[0];
  const exampleSize = example ? (cutSizes(example)[0] ?? sizesFor(example, site)[0]) : undefined;
  const extra = toppings.find((t) => t.price > 0);
  const base = example && exampleSize ? priceIn(example, exampleSize) : 0;
  const total = (withExtras: boolean) =>
    cut(base, percent) + (extra ? (withExtras ? cut(extra.price, percent) : extra.price) : 0);

  const missing = !validPercent
    ? `Pon un porcentaje entre ${PERCENT.min} y ${PERCENT.max}.`
    : some && d.sizeIds.length === 0
      ? "Marca al menos una medida del vaso."
      : chosen.length === 0
      ? "Marca al menos un producto."
      : !chosen.some(fits)
        ? "Ninguno de esos productos se vende en esa medida."
      : !d.name.trim()
        ? "Ponle un nombre."
        : null;

  /** Lo que hay que saber de un producto que ya tiene otra rebaja. */
  function noteFor(p: Product) {
    const mine = cutSizes(p);
    if (mine.length === 0) return "No se vende en esa medida";
    // Sólo chocan si los dos rebajan el mismo vaso.
    const size = mine.find((s) => discountFor(p.id, s.id, others));
    const other = size ? discountFor(p.id, size.id, others) : null;
    if (size && other) {
      const este = { ...d, id: "este", productIds: [p.id], sizeIds: some ? d.sizeIds : [] };
      const wins = d.active && discountFor(p.id, size.id, [...others, este]);
      return wins && wins.id !== "este"
        ? `Se queda con ${percentLabel(other)} de «${other.name}»`
        : `Hoy tiene ${percentLabel(other)} de «${other.name}»`;
    }
    return dailyIds.includes(p.id) ? "En «Del día» manda el precio del día" : null;
  }

  return (
    <form
      className="view-in pb-28"
      onSubmit={(e) => {
        e.preventDefault();
        // Sólo los que siguen en el menú: los borrados no vuelven.
        if (!missing) onSave({
            ...d,
            name: d.name.trim(),
            productIds: chosen.map((p) => p.id),
            sizeIds: some ? d.sizeIds : [],
          });
      }}
    >
      <PanelHead title={initial.id ? "Editar descuento" : "Nuevo descuento"}>
        Mientras lo armas vas viendo cómo queda en la tienda.
      </PanelHead>

      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="grid min-w-0 gap-5">
          <Block title="¿Cuánto descuento?">
            <div className="flex flex-wrap items-center gap-2">
              {QUICK.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={d.percent === n}
                  onClick={() => setPercent(String(n))}
                  className={`min-h-12 min-w-16 rounded-2xl border-[1.5px] px-3 text-lg font-semibold transition-[transform,background-color] duration-100 active:scale-95 ${
                    d.percent === n ? "border-ink bg-mango text-ink" : "border-ink/25 bg-white hover:border-ink"
                  }`}
                >
                  {n} %
                </button>
              ))}
              <label className="flex items-center gap-2 pl-1">
                <span className="text-ink/70">u otro</span>
                <span className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Porcentaje"
                    value={typed}
                    onChange={(e) => setPercent(e.target.value)}
                    className="input w-24 rounded-2xl pr-9 text-lg font-semibold tabular-nums"
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink/60">
                    %
                  </span>
                </span>
              </label>
            </div>
          </Block>

          <Block title="¿En qué medidas del vaso?">
            <div role="radiogroup" aria-label="¿En qué medidas del vaso?" className="flex flex-wrap gap-2">
              {[false, true].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  role="radio"
                  aria-checked={some === v}
                  onClick={() => setSome(v)}
                  className={`min-h-12 rounded-2xl border-[1.5px] px-4 text-lg font-semibold transition-[transform,background-color] duration-100 active:scale-[0.98] ${
                    some === v ? "border-ink bg-ink text-paper" : "border-ink/25 bg-white hover:border-ink"
                  }`}
                >
                  {v ? "Sólo en algunas" : "En todas"}
                </button>
              ))}
            </div>
            {some ? (
              <div className="view-in mt-3 flex flex-wrap gap-2">
                {sizes.map((s) => {
                  const on = d.sizeIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set({
                          sizeIds: on ? d.sizeIds.filter((x) => x !== s.id) : [...d.sizeIds, s.id],
                        })
                      }
                      className={`min-h-14 min-w-24 rounded-2xl border-[1.5px] px-4 py-1.5 text-left leading-tight transition-[transform,background-color] duration-100 active:scale-95 ${
                        on ? "border-ink bg-mango text-ink" : "border-ink/25 bg-white hover:border-ink"
                      }`}
                    >
                      <span className="block text-lg font-semibold">{s.volume}</span>
                      <span className="block text-[0.92rem]">{s.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </Block>

          <Block title="¿Qué rebaja?">
            <div role="radiogroup" aria-label="¿Qué rebaja?" className="grid gap-2 sm:grid-cols-2">
              {[false, true].map((withExtras) => (
                <button
                  key={String(withExtras)}
                  type="button"
                  role="radio"
                  aria-checked={d.withExtras === withExtras}
                  onClick={() => set({ withExtras })}
                  className={`flex flex-col rounded-2xl border-[1.5px] p-4 text-left transition-[transform,background-color] duration-100 active:scale-[0.98] ${
                    d.withExtras === withExtras
                      ? "border-ink bg-ink text-paper"
                      : "border-ink/25 bg-white hover:border-ink"
                  }`}
                >
                  <span className="block text-lg font-semibold leading-tight">
                    {withExtras ? "La bebida con sus adicionales" : "Sólo la bebida"}
                  </span>
                  <span className="mt-1 block leading-snug opacity-80">
                    {withExtras
                      ? "Lo que le agreguen también baja de precio."
                      : "Lo que le agreguen se cobra completo."}
                  </span>
                  {example && extra ? (
                    <span className="mt-3 block border-t-[1.5px] border-current/20 pt-3 text-[0.9rem] leading-snug">
                      {example.name} {exampleSize?.volume} con {extra.name.trim().toLowerCase()}: <s>{money(base + extra.price)}</s>{" "}
                      <b className="whitespace-nowrap">{money(total(withExtras))}</b>
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </Block>

          <Block title="¿A qué productos?" aside={`${chosen.length} de ${sellable.length}`}>
            <div className="flex flex-wrap gap-2">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por nombre"
                aria-label="Buscar producto"
                className="input min-w-0 flex-1 basis-48 rounded-2xl"
              />
              <select
                value={cat}
                onChange={(e) => setCat(e.target.value)}
                aria-label="Categoría"
                className="input min-w-0 flex-1 basis-44 rounded-2xl first-letter:uppercase"
              >
                <option value="todo">Todas las categorías</option>
                {categories
                  .filter((c) => sellable.some((p) => p.category === c.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={toggleShown}
                disabled={shown.length === 0}
                className="btn btn-sm btn-paper disabled:opacity-40"
              >
                {allShown ? "Quitar estos" : `Marcar ${shown.length === 1 ? "este" : `estos ${shown.length}`}`}
              </button>
            </div>

            {shown.length === 0 ? (
              <p className="mt-4 rounded-2xl border-[1.5px] border-dashed border-ink/25 px-4 py-8 text-center text-ink/70">
                Ningún producto con ese nombre en esta categoría.
              </p>
            ) : (
              <ul className="mt-3 grid max-h-[30rem] gap-2 overflow-y-auto overscroll-contain pr-1 sm:grid-cols-2">
                {shown.map((p) => {
                  const on = d.productIds.includes(p.id);
                  const size = cutSizes(p)[0] ?? sizesFor(p, site)[0];
                  const price = priceIn(p, size);
                  const note = on ? noteFor(p) : null;
                  return (
                    <li key={p.id}>
                      <label
                        className={`relative flex h-full min-h-16 cursor-pointer items-center gap-3 rounded-2xl border-[1.5px] p-2 pr-3 transition-colors duration-100 has-focus-visible:outline-3 has-focus-visible:outline-ube ${
                          on ? "border-ink bg-mango/12" : "border-ink/15 bg-white hover:border-ink"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => toggle(p.id)}
                          className="sr-only"
                        />
                        <Thumb p={p} uid="elige" className="h-12 w-12" />
                        <span className="min-w-0 flex-1 leading-tight">
                          <span className="block font-medium first-letter:uppercase">{p.name}</span>
                          <span className="mt-0.5 block text-[0.88rem] text-ink/70">
                            {size.volume}:{" "}
                            {on && percent && fits(p) ? (
                              <>
                                <s>{money(price)}</s> <b className="text-ink">{money(cut(price, percent))}</b>
                              </>
                            ) : (
                              money(price)
                            )}
                          </span>
                          {note ? <span className="mt-1 block text-[0.8rem] text-ube-deep">{note}</span> : null}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg border-[1.5px] ${
                            on ? "border-ink bg-mango" : "border-ink/35 bg-white"
                          }`}
                        >
                          {on ? (
                            <svg width="14" height="14" viewBox="0 0 16 16">
                              <path
                                className="check-draw"
                                pathLength={1}
                                d="M2.5 8.5l4 4 7-9"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </Block>

          <Block title="¿Cómo se llama?" aside="Lo ven los clientes">
            <input
              type="text"
              value={d.name}
              maxLength={DISCOUNT_NAME_MAX}
              onChange={(e) => set({ name: e.target.value })}
              placeholder="Semana del mango"
              aria-label="Nombre del descuento"
              className="input rounded-2xl text-lg"
            />
          </Block>
        </div>

        <aside className="order-first lg:sticky lg:top-6 lg:order-none" aria-label="Así se ve en la tienda">
          <p className="mb-2 font-medium text-ink/70">Así se ve en la tienda</p>
          {example ? (
            <div className="card-ink card-still flex items-center gap-4 p-4 lg:block">
              <div className="w-24 shrink-0 lg:mx-auto lg:w-[62%]">
                <VesselArt
                  uid="descuento-ejemplo"
                  vessel={example.vessel}
                  color={example.color}
                  ingredients={example.ingredients}
                  media={example.media}
                  mediaScale={example.mediaScale}
                  sizes="180px"
                  className="h-auto w-full"
                  alt=""
                />
              </div>
              <div className="min-w-0 lg:mt-3">
                <DiscountTag discount={{ name: d.name.trim(), percent }} named={Boolean(d.name.trim())} />
                <p className="u-display mt-3 text-[1.5rem] first-letter:uppercase">{example.name}</p>
                {/* Todas las medidas, también las que no bajan: así se ve en cuál aplica. */}
                <ul className="mt-2 grid gap-1">
                  {sizesFor(example, site).map((s) => {
                    const list = priceIn(example, s);
                    const on = cutSizes(example).some((x) => x.id === s.id);
                    return (
                      <li key={s.id} className="flex flex-wrap items-baseline gap-x-2">
                        <span className="w-12 shrink-0 text-ink/75">{s.volume}</span>
                        <span className={on ? "u-price text-lg" : ""}>
                          {money(on ? cut(list, percent) : list)}
                        </span>
                        {on && percent ? <s className="text-ink/60">{money(list)}</s> : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          ) : (
            <p className="text-ink/70">Aún no hay productos con precio en el menú.</p>
          )}
        </aside>
      </div>

      <div className="team-bar">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2">
          <p aria-live="polite" className={`min-w-0 flex-1 basis-44 font-medium ${error ? "text-mango-deep" : "text-ink/75"}`}>
            {error ??
              missing ??
              `${percentLabel(d)} en ${plural(chosen.length)}, ${
                some ? `sólo en ${sizeNames(sizes.filter((s) => d.sizeIds.includes(s.id)))}` : "en todas las medidas"
              }${d.withExtras ? ", con sus adicionales" : ""}.`}
          </p>
          <Switch
            on={d.active}
            onClick={() => set({ active: !d.active })}
            label={d.active ? "Guardarlo apagado" : "Guardarlo encendido"}
          />
          <div className="flex gap-2 max-sm:w-full max-sm:[&>button]:flex-1">
            <button type="button" onClick={onCancel} className="btn btn-sm btn-paper">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={Boolean(missing) || pending}
              className="btn btn-sm btn-mango disabled:cursor-not-allowed disabled:opacity-45"
            >
              {pending ? (
                <>
                  <CupLoader /> Guardando…
                </>
              ) : (
                "Guardar descuento"
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

function Block({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-[22px] border-[1.5px] border-ink/15 bg-white p-4 sm:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[1.15rem] font-semibold tracking-[-0.015em]">{title}</h2>
        {aside ? <p className="shrink-0 text-[0.9rem] text-ink/65">{aside}</p> : null}
      </div>
      {children}
    </section>
  );
}
