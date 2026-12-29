"use client";

import { useMemo, useState } from "react";
import DiscountTag from "../DiscountTag";
import VesselArt from "../VesselArt";
import { useCart } from "../CartProvider";
import { useSite } from "../SiteProvider";
import {
  MAX_QTY,
  SWEETNESS,
  defaultOptions,
  extraPrice,
  extrasFor,
  money,
  sideLine,
  unitPrice,
  type LineOptions,
} from "@/lib/cart";
import type { Product } from "@/lib/content";
import { isDailyLine, kioskLine, kioskPrices } from "@/lib/kiosk-menu";
import { Icon, Stepper, type IconName } from "./ui";

/** Las partes de la ficha. Todas traen algo elegido: se puede agregar desde cualquiera. */
export type SheetPart = "vaso" | "adicionales" | "aparte";

export type SheetTarget = {
  product: Product;
  daily: boolean;
  sizeId?: string;
  /** La línea del pedido que se está cambiando. */
  lineKey?: string;
  part?: SheetPart;
};

/**
 * La ficha del quiosco, a pantalla completa.
 *
 * Es otra que la de la tienda porque se usa de pie y con el dedo: en vez de una
 * lista larga que hay que bajar —y donde los adicionales quedaban escondidos—,
 * son tres partes con nombre. Lo que se le echa a la bebida y lo que va aparte
 * van en partes distintas, con otro color y otro dibujo. «Agregar» está siempre
 * en el mismo sitio, así que quien no quiere nada más termina en un toque.
 */
export default function KioskSheet({ target, onClose }: { target: SheetTarget; onClose: () => void }) {
  const site = useSite();
  const { add, replaceLine, lineByKey } = useCart();
  const { product, lineKey } = target;
  const editing = lineKey ? lineByKey(lineKey) : undefined;
  const daily = editing ? isDailyLine(editing) : target.daily;
  const prices = useMemo(() => kioskPrices(product, site, daily), [product, site, daily]);

  const [options, setOptions] = useState<LineOptions>(
    () =>
      editing?.options ??
      defaultOptions(site.builderBases[0]?.name ?? "", target.sizeId ?? prices[0]?.size.id ?? ""),
  );
  const [qty, setQty] = useState(editing?.qty ?? 1);
  const [aparte, setAparte] = useState<Record<string, number>>({});

  // Al cambiar una bebida ya pedida no salen los extras: son otra línea.
  const partes: { id: SheetPart; name: string; icon: IconName }[] = [
    { id: "vaso", name: "Tu bebida", icon: "bag" },
    ...(site.toppings.length > 0
      ? [{ id: "adicionales" as const, name: "Adicionales", icon: "drop" as const }]
      : []),
    ...(!editing && site.sides.length > 0
      ? [{ id: "aparte" as const, name: "Extras", icon: "aside" as const }]
      : []),
  ];
  const [part, setPart] = useState<SheetPart>(
    partes.some((p) => p.id === target.part) ? target.part! : "vaso",
  );
  const index = partes.findIndex((p) => p.id === part);
  const next = partes[index + 1];

  const at = prices.find((x) => x.size.id === options.size) ?? prices[0];
  if (!at) return null;

  const discount = at.discount;
  const set = <K extends keyof LineOptions>(k: K, v: LineOptions[K]) =>
    setOptions((o) => ({ ...o, [k]: v }));
  const toggle = (name: string) =>
    set(
      "extras",
      options.extras.includes(name)
        ? options.extras.filter((n) => n !== name)
        : [...options.extras, name],
    );

  const unit = unitPrice(at.price, options, extrasFor(site.toppings, discount));
  const sidesTotal = site.sides.reduce((n, t) => n + t.price * (aparte[t.name] ?? 0), 0);
  const sidesCount = Object.values(aparte).reduce((n, x) => n + x, 0);
  const total = unit * qty + sidesTotal;

  // El vaso crece con la medida: del 80 % el pequeño al 100 % el grande.
  const sizeAt = prices.indexOf(at);
  const scale = prices.length > 1 ? 0.8 + (0.2 * sizeAt) / (prices.length - 1) : 1;

  const guardar = () => {
    const input = kioskLine(product, at, options, qty);
    if (editing) replaceLine(editing.key, input);
    else {
      add(input);
      for (const t of site.sides) {
        const n = aparte[t.name] ?? 0;
        if (n > 0) add({ ...sideLine(t), qty: n, quiet: true });
      }
    }
    onClose();
  };

  const resumen: Record<SheetPart, string> = {
    vaso: `${at.size.label} ${at.size.volume}`.trim(),
    adicionales: options.extras.length > 0 ? `${options.extras.length} en tu bebida` : "Se le echan a la bebida",
    aparte: sidesCount > 0 ? `${sidesCount} en tu pedido` : "Van aparte",
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={product.name.trim()}
      className="sheet-in kiosk fixed inset-x-0 bottom-0 top-[var(--kiosk-top,0px)] z-[80] flex flex-col bg-paper text-ink"
    >
      <div className="flex min-h-0 flex-1 portrait:flex-col">
        {/* La bebida, quieta: siempre se ve qué se está armando y cuánto va. */}
        <aside className="flex shrink-0 bg-[#fffdfb] border-ink landscape:w-[21rem] landscape:flex-col landscape:border-r-[1.5px] landscape:p-6 portrait:items-center portrait:gap-6 portrait:border-b-[1.5px] portrait:px-8 portrait:py-5 max-sm:gap-3 max-sm:px-3 max-sm:py-3">
          <div className="flex justify-center landscape:min-h-0 landscape:flex-1 portrait:h-[min(22rem,28vh)] max-sm:h-32">
            <div
              className="h-full origin-bottom transition-transform landscape:mt-auto landscape:max-h-[24rem] duration-200 ease-[var(--ease-pop)]"
              style={{ transform: `scale(${scale})` }}
            >
              <VesselArt
                uid={`ficha-${product.id}`}
                vessel={product.vessel}
                color={product.color}
                ingredients={product.ingredients}
                media={product.media}
                mediaScale={product.mediaScale}
                sizes="(orientation: portrait) 30vw, 300px"
                eager
                preview
                className="h-full w-auto"
                alt=""
              />
            </div>
          </div>
          <div className="min-w-0 landscape:mt-5 portrait:flex-1">
            {discount ? (
              <span className="mb-3 inline-block origin-left scale-110">
                <DiscountTag discount={discount} named />
              </span>
            ) : at.daily ? (
              <span className="mb-3 inline-block -rotate-3 rounded-lg border-[1.5px] border-ink bg-matcha px-2.5 py-1 font-semibold shadow-[2px_2px_0_0_var(--color-ink)]">
                Del día
              </span>
            ) : null}
            <h2 className="text-4xl first-letter:uppercase max-sm:text-2xl">{product.name.trim()}</h2>
            <p className="mt-2 line-clamp-3 text-base leading-snug text-ink/70 max-sm:line-clamp-1">
              {product.tagline}
            </p>
            <p className="mt-3 flex items-baseline gap-3">
              <span className="u-price text-3xl">{money(at.price)}</span>
              {at.price < at.list ? (
                <s className="u-price text-lg font-normal text-ink/65">{money(at.list)}</s>
              ) : null}
            </p>
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div
            role="tablist"
            aria-label="Partes de tu bebida"
            className="grid shrink-0 auto-cols-fr grid-flow-col gap-2 border-b-[1.5px] border-ink/15 px-6 py-3.5 max-sm:px-3"
          >
            {partes.map((p, i) => {
              const on = p.id === part;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setPart(p.id)}
                  className={`flex h-16 min-w-0 items-center gap-3 rounded-2xl border-[1.5px] px-3 text-left ${
                    on ? "border-ink bg-ink text-paper" : "border-ink/25 bg-white"
                  }`}
                >
                  <span
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-base font-semibold max-sm:hidden ${
                      on ? "bg-paper text-ink" : "bg-paper-2"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate text-lg font-semibold">{p.name}</span>
                    <span className={`block truncate text-sm ${on ? "text-paper/80" : "text-ink/70"}`}>
                      {resumen[p.id]}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div key={part} role="tabpanel" className="fade-in kiosk-scroll min-h-0 flex-1 px-6 py-5 max-sm:px-3">
            {part === "vaso" ? (
              <div className="grid gap-6">
                {prices.length > 1 ? (
                  <Grupo label="Tamaño" className="auto-cols-fr grid-flow-col">
                    {prices.map((x, i) => (
                      <Opcion
                        key={x.size.id}
                        radio
                        active={x === at}
                        onClick={() => set("size", x.size.id)}
                        className="relative min-h-36 flex-col justify-end text-center"
                      >
                        <Vaso className={["h-8", "h-10", "h-12"][Math.min(2, i)]} />
                        <span className="text-lg font-semibold leading-tight">
                          {x.size.label} <span className="font-normal">{x.size.volume}</span>
                        </span>
                        <span className="flex flex-wrap items-baseline justify-center gap-x-2">
                          <span className="u-price text-xl">{money(x.price)}</span>
                          {x.price < x.list ? (
                            <s className="u-price text-base font-normal opacity-75">{money(x.list)}</s>
                          ) : null}
                        </span>
                      </Opcion>
                    ))}
                  </Grupo>
                ) : null}
                {site.builderBases.length > 0 ? (
                  <Grupo label="Base" className="grid-cols-2">
                    {site.builderBases.map((b) => (
                      <Opcion
                        key={b.name}
                        radio
                        active={options.base === b.name}
                        onClick={() => set("base", b.name)}
                      >
                        <span
                          className="h-7 w-7 shrink-0 rounded-full border-[1.5px] border-ink"
                          style={{ background: b.color }}
                        />
                        {b.name}
                      </Opcion>
                    ))}
                  </Grupo>
                ) : null}
                <Grupo label="Dulzor" className="grid-cols-3">
                  {SWEETNESS.map((s) => (
                    <Opcion
                      key={s.id}
                      radio
                      active={options.sweet === s.id}
                      onClick={() => set("sweet", s.id)}
                      className="justify-center text-center"
                    >
                      {s.label}
                    </Opcion>
                  ))}
                </Grupo>
              </div>
            ) : part === "adicionales" ? (
              <>
                <Titulo icon="drop" tone="bg-ube text-white" title="Dentro de tu bebida">
                  Toca los que quieras; se los echamos al prepararla.
                  {discount?.withExtras ? " Hoy también tienen descuento." : ""}
                </Titulo>
                <div className="mt-4 grid grid-cols-3 gap-2.5 max-sm:grid-cols-2">
                  {site.toppings.map((t) => {
                    const on = options.extras.includes(t.name);
                    const price = extraPrice(t.price, discount);
                    return (
                      <button
                        key={t.name}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(t.name)}
                        className={`flex min-h-20 items-center gap-3 rounded-2xl border-[1.5px] px-3.5 py-2.5 text-left ${
                          on ? "border-ink bg-ube text-white" : "border-ink/25 bg-white"
                        }`}
                      >
                        <span className="min-w-0 flex-1 text-lg font-medium leading-tight">
                          <span className="block break-words">{t.name.trim()}</span>
                          <span className="mt-0.5 block text-base font-normal opacity-85">
                            +{money(price)} {price < t.price ? <s>{money(t.price)}</s> : null}
                          </span>
                        </span>
                        <span
                          className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border-[1.5px] ${
                            on ? "border-white" : "border-ink/30"
                          }`}
                        >
                          <Icon name={on ? "check" : "plus"} className="h-5 w-5" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <Titulo icon="aside" tone="bg-pulp" title="Aparte de tu bebida">
                  No van dentro del vaso: te los entregamos al lado.
                </Titulo>
                <div className="mt-4 grid grid-cols-2 gap-3 max-sm:grid-cols-1">
                  {site.sides.map((t) => (
                    <Extra
                      key={t.name}
                      name={t.name}
                      price={t.price}
                      value={aparte[t.name] ?? 0}
                      onChange={(n) => setAparte((a) => ({ ...a, [t.name]: n }))}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <footer className="flex shrink-0 items-center gap-3 border-t-[1.5px] border-ink bg-[#fffdfb] px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] max-sm:flex-wrap max-sm:px-3">
        <button type="button" onClick={onClose} className="btn btn-paper h-16 shrink-0 px-5">
          <Icon name="back" /> Volver
        </button>
        <div className="mr-auto">
          <Stepper value={qty} onChange={setQty} max={MAX_QTY} name={product.name.trim()} />
        </div>
        {next ? (
          <button
            type="button"
            onClick={() => setPart(next.id)}
            className="btn h-16 shrink-0 bg-ink px-6 text-paper portrait:px-4 portrait:max-md:hidden"
          >
            <span className="block first-letter:uppercase">
              <span className="portrait:hidden">Ver </span>
              {next.id === "adicionales" ? "adicionales" : "extras"}
            </span>
            <Icon name="next" />
          </button>
        ) : null}
        <button type="button" onClick={guardar} className="btn btn-mango h-16 min-w-[13rem] shrink-0 px-6 text-xl portrait:px-4 max-sm:w-full">
          {editing ? "Guardar" : "Agregar"} <span className="whitespace-nowrap">· {money(total)}</span>
        </button>
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Grupo({ label, className, children }: { label: string; className: string; children: React.ReactNode }) {
  return (
    <div role="radiogroup" aria-label={label}>
      <h3 className="mb-2.5 text-xl">{label}</h3>
      <div className={`grid gap-2.5 ${className}`}>{children}</div>
    </div>
  );
}

function Opcion({
  active,
  radio = false,
  onClick,
  className = "",
  children,
}: {
  active: boolean;
  radio?: boolean;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role={radio ? "radio" : undefined}
      aria-checked={radio ? active : undefined}
      onClick={onClick}
      className={`flex min-h-16 items-center gap-3 rounded-2xl border-[1.5px] px-4 py-3 text-lg font-medium leading-tight transition-colors duration-100 ${
        active ? "border-ink bg-ink text-paper" : "border-ink/25 bg-white"
      } ${className}`}
    >
      {children}
    </button>
  );
}

function Titulo({
  icon,
  tone,
  title,
  children,
}: {
  icon: IconName;
  tone: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-4">
      <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl border-[1.5px] border-ink ${tone}`}>
        <Icon name={icon} className="h-8 w-8" />
      </span>
      <div>
        <h3 className="text-2xl">{title}</h3>
        <p className="mt-1 text-lg leading-snug text-ink/75">{children}</p>
      </div>
    </div>
  );
}

/** Un extra: con foto de botella, fondo amarillo y cuántos se quieren. No es una opción de la bebida. */
export function Extra({
  name,
  price,
  value,
  onChange,
}: {
  name: string;
  price: number;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex min-h-24 items-center gap-3 rounded-2xl border-[1.5px] border-ink bg-white p-3">
      <span className="grid h-16 w-14 shrink-0 place-items-center rounded-xl border-[1.5px] border-ink bg-pulp">
        <Icon name="aside" className="h-9 w-9" />
      </span>
      <span className="min-w-0 flex-1 text-lg font-medium leading-tight">
        <span className="block break-words">{name.trim()}</span>
        <span className="block text-base font-normal text-ink/75">{money(price)}</span>
      </span>
      {value > 0 ? (
        <Stepper value={value} onChange={onChange} min={0} max={MAX_QTY} name={name.trim()} />
      ) : (
        <button
          type="button"
          onClick={() => onChange(1)}
          aria-label={`Agregar ${name.trim()}`}
          className="btn btn-paper shrink-0 px-5"
        >
          <Icon name="plus" className="h-5 w-5" /> Llevar
        </button>
      )}
    </div>
  );
}

const Vaso = ({ className }: { className: string }) => (
  <svg viewBox="0 0 24 28" aria-hidden="true" className={`w-auto ${className}`}>
    <path
      d="M4 7h16M5 7l2 19h10l2-19M12 7l2-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
