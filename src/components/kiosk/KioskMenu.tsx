"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import DiscountTag from "../DiscountTag";
import VesselArt from "../VesselArt";
import { useCart } from "../CartProvider";
import { useSite } from "../SiteProvider";
import { extraPrice, money, productDiscount, salePrice, type CartLine } from "@/lib/cart";
import type { KioskCategory, Product } from "@/lib/content";
import {
  aisleOfBox,
  goodDaily,
  kioskAisles,
  kioskDeals,
  kioskPrices,
  type KioskAisle,
  type KioskPrice,
} from "@/lib/kiosk-menu";
import { menuSample } from "@/lib/recommended";
import { Icon, SideArt } from "./ui";

const INICIO = "inicio";
/** Las rebajas que se recomiendan en el inicio. Las demás se ven en su categoría. */
const RECOMENDADAS = 6;
/** Con menos rebajas que una fila, el inicio se completa con bebidas de la carta. */
const POCAS = 3;

/**
 * El menú: a la izquierda todas las categorías, siempre a la vista; a la
 * derecha, lo de la que se eligió. Empieza en «Inicio», que recomienda lo que
 * hoy sale más barato y enseña los botones del equipo.
 */
export default function KioskMenu({
  parada,
  onParada,
  onPersonalizar,
  onAgregar,
}: {
  parada: string;
  onParada: (id: string) => void;
  onPersonalizar: (product: Product, daily: boolean, sizeId?: string) => void;
  onAgregar: (product: Product, at: KioskPrice) => void;
}) {
  const site = useSite();
  const aisles = useMemo(() => kioskAisles(site), [site]);
  const deals = useMemo(() => kioskDeals(site), [site]);
  const good = useMemo(() => goodDaily(site), [site]);
  // Un día sin rebajas el inicio no se queda en los botones: ofrece las más pedidas.
  const sugeridas = useMemo(() => {
    if (deals.length >= POCAS) return [];
    const vistos = new Set(deals.map((d) => d.product.id));
    const enMenu = new Set(aisles.flatMap((a) => a.products.map((p) => p.id)));
    const libres = site.products.filter((p) => enMenu.has(p.id) && !vistos.has(p.id));
    return menuSample(libres, site.dailyIds, RECOMENDADAS);
  }, [aisles, deals, site.products, site.dailyIds]);
  const activa = aisles.find((a) => a.id === parada);
  const cajas = site.kiosk.categories.flatMap((box) => {
    const aisle = aisleOfBox(box, aisles);
    return aisle ? [{ box, aisle }] : [];
  });

  const contenido = useRef<HTMLDivElement>(null);
  const actual = activa?.id ?? INICIO;
  useEffect(() => {
    contenido.current?.scrollTo({ top: 0 });
  }, [actual]);

  const tarjeta = (product: Product, daily: boolean) => (
    <Tarjeta
      key={product.id}
      product={product}
      daily={daily}
      prices={kioskPrices(product, site, daily)}
      onPersonalizar={(sizeId) => onPersonalizar(product, daily, sizeId)}
      onAgregar={(at) => onAgregar(product, at)}
    />
  );
  const rejilla = "grid gap-5 max-sm:grid-cols-1 portrait:grid-cols-2 landscape:grid-cols-3";

  return (
    <div className="flex min-h-0 flex-1">
      <nav
        aria-label="Categorías"
        className="kiosk-scroll kiosk-more flex w-56 shrink-0 flex-col gap-1 border-r-[1.5px] border-ink bg-paper-2 p-2.5 pb-14 portrait:w-48 portrait:p-2 portrait:pb-14 max-sm:w-24"
      >
        <Parada activa={actual === INICIO} onClick={() => onParada(INICIO)} name="Inicio">
          <Icon name="home" className="h-7 w-7" />
        </Parada>
        {aisles.map((a) => (
          <Parada key={a.id} activa={actual === a.id} onClick={() => onParada(a.id)} name={a.name}>
            <MiniaturaDe aisle={a} />
          </Parada>
        ))}
      </nav>

      <div ref={contenido} className="kiosk-scroll min-w-0 flex-1 px-6 pb-10 pt-6 max-sm:px-3">
        {activa ? (
          <section key={activa.id} className="fade-in">
            <h1 className="text-5xl first-letter:uppercase">{activa.name.trim()}</h1>
            <div className={`mt-5 ${rejilla}`}>
              {activa.products.map((p) => tarjeta(p, activa.daily || good.has(p.id)))}
            </div>
          </section>
        ) : (
          <div className="fade-in">
            {deals.length > 0 ? (
              <section className="mb-9">
                <h1 className="text-5xl">Hoy te sale más barato</h1>
                <div className={`mt-5 ${rejilla}`}>
                  {deals.slice(0, RECOMENDADAS).map((d) => tarjeta(d.product, d.daily))}
                </div>
              </section>
            ) : null}
            <section>
              <h2 className={deals.length > 0 ? "text-4xl" : "text-5xl"}>¿Qué te provoca?</h2>
              <div className="mt-5 grid gap-5 max-sm:grid-cols-1 portrait:grid-cols-2 landscape:grid-cols-3">
                {cajas.map(({ box, aisle }) => (
                  <Caja key={box.id} box={box} aisle={aisle} onClick={() => onParada(aisle.id)} />
                ))}
              </div>
            </section>
            {sugeridas.length > 0 ? (
              <section className="mt-9">
                <h2 className="text-4xl">Para empezar</h2>
                <div className={`mt-5 ${rejilla}`}>
                  {sugeridas.map((p) => tarjeta(p, good.has(p.id)))}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Parada({
  activa,
  onClick,
  name,
  children,
}: {
  activa: boolean;
  onClick: () => void;
  name: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={activa ? "true" : undefined}
      className={`flex min-h-16 shrink-0 items-center gap-3 rounded-2xl border-[1.5px] px-2.5 py-1.5 text-left text-lg font-medium leading-tight transition-colors duration-100 active:bg-ink/10 portrait:gap-2 portrait:px-2 portrait:text-base max-sm:flex-col max-sm:gap-1 max-sm:text-center max-sm:text-sm ${
        activa ? "border-ink bg-ink text-paper active:bg-ink" : "border-transparent"
      }`}
    >
      <span
        className={`grid h-12 w-10 shrink-0 place-items-center portrait:w-9 ${activa ? "" : "text-ink"}`}
        aria-hidden="true"
      >
        {children}
      </span>
      <span className="min-w-0 break-words first-letter:uppercase">{name.trim()}</span>
    </button>
  );
}

function MiniaturaDe({ aisle }: { aisle: KioskAisle }) {
  if (aisle.icon) return <span className="text-3xl leading-none">{aisle.icon}</span>;
  const p = aisle.products.find((x) => x.media) ?? aisle.products[0];
  return (
    <VesselArt
      uid={`parada-${aisle.id}`}
      vessel={p.vessel}
      color={p.color}
      ingredients={p.ingredients}
      media={p.media}
      sizes="60px"
      className="h-12 w-auto"
      alt=""
    />
  );
}

/** Uno de los botones que el equipo arma en «Quiosco», con lo que hay adentro asomado. */
function Caja({ box, aisle, onClick }: { box: KioskCategory; aisle: KioskAisle; onClick: () => void }) {
  const fotos = aisle.products.filter((p) => p.media).slice(0, 3);
  return (
    <button
      type="button"
      onClick={onClick}
      className="card-ink card-still flex h-64 flex-col sm:portrait:last:odd:col-span-2 overflow-hidden text-left transition-transform active:scale-[0.98]"
    >
      <span
        className="relative flex min-h-0 flex-1 items-end justify-center gap-1 overflow-hidden border-b-[1.5px] border-ink px-3 pt-4"
        style={{ background: box.color }}
        aria-hidden="true"
      >
        {fotos.length > 0 ? (
          fotos.map((p) => (
            <VesselArt
              key={p.id}
              uid={`caja-${box.id}-${p.id}`}
              vessel={p.vessel}
              color={p.color}
              ingredients={p.ingredients}
              media={p.media}
              className="max-h-full min-w-0 max-w-[31%] flex-1"
              alt=""
            />
          ))
        ) : (
          <span className="self-center text-7xl">{box.icon}</span>
        )}
      </span>
      <span className="flex items-center gap-3 px-5 py-4">
        <span className="u-display min-w-0 flex-1 text-3xl">{box.name}</span>
        <Icon name="next" className="h-7 w-7" />
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */

/**
 * Una bebida. Cada medida dice su precio y se toca ahí mismo; «Agregar» la echa
 * de una y «Personalizar» abre la ficha, igual que tocar la foto.
 */
function Tarjeta({
  product,
  daily,
  prices,
  onPersonalizar,
  onAgregar,
}: {
  product: Product;
  daily: boolean;
  prices: KioskPrice[];
  onPersonalizar: (sizeId?: string) => void;
  onAgregar: (at: KioskPrice) => void;
}) {
  const site = useSite();
  const [picked, setPicked] = useState<string | null>(null);
  // Lo del día se ofrece en la medida que lo tiene; lo demás, en la primera.
  const at =
    prices.find((x) => x.size.id === picked) ?? prices.find((x) => x.daily) ?? prices[0];
  const promo = daily && prices.some((x) => x.daily) ? null : productDiscount(product, site);
  const why = daily ? site.dailyOffer[product.id]?.why : undefined;
  const off = product.soldOut || !at;

  return (
    <article className={`card-ink card-still flex flex-col p-4 ${off ? "shadow-none" : ""}`}>
      <button
        type="button"
        disabled={off}
        onClick={() => onPersonalizar(at?.size.id)}
        aria-label={`Elegir ${product.name.trim()}`}
        className="flex flex-1 flex-col text-left"
      >
        <span className={`mx-auto block h-44 ${off ? "opacity-40 grayscale" : ""}`}>
          <VesselArt
            uid={`quiosco-${product.id}`}
            vessel={product.vessel}
            color={product.color}
            ingredients={product.ingredients}
            media={product.media}
            mediaScale={product.mediaScale}
            sizes="(orientation: portrait) 24vw, 180px"
            className="h-full w-auto"
            alt=""
          />
        </span>
        <span className="u-display mt-3 block text-2xl leading-[1.05] first-letter:uppercase">
          {product.name.trim()}
        </span>
        <span className="mt-1.5 line-clamp-2 text-base leading-snug text-ink/70">
          {why || product.tagline}
        </span>
      </button>

      <span className="pointer-events-none absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-col items-start gap-2">
        {product.soldOut ? (
          <Sello className="bg-ink text-paper">Agotado</Sello>
        ) : daily && prices.some((x) => x.daily) ? (
          <Sello className="bg-matcha">Del día</Sello>
        ) : promo ? (
          <span className="origin-top-left scale-125">
            <DiscountTag discount={promo.discount} only={promo.partial ? promo.sizes : undefined} />
          </span>
        ) : null}
      </span>

      {at ? (
        <div
          className="mt-4 grid auto-cols-fr grid-flow-col gap-1.5"
          role={prices.length > 1 ? "radiogroup" : undefined}
          aria-label={prices.length > 1 ? `Tamaño de ${product.name.trim()}` : undefined}
        >
          {prices.map((x) => (
            <Medida
              key={x.size.id}
              at={x}
              single={prices.length === 1}
              active={x === at}
              disabled={Boolean(off)}
              onClick={() => setPicked(x.size.id)}
            />
          ))}
        </div>
      ) : null}

      <div className="mt-3 grid grid-cols-[1.1fr_1fr] gap-2">
        <button
          type="button"
          disabled={off}
          onClick={() => onPersonalizar(at?.size.id)}
          className="btn btn-paper px-0 text-[0.95rem] shadow-none"
          aria-label={`Personalizar ${product.name.trim()}`}
        >
          Personalizar
        </button>
        <button
          type="button"
          disabled={off}
          onClick={() => at && onAgregar(at)}
          className="btn btn-mango px-1"
        >
          {off ? "Agotado" : "Agregar"}
        </button>
      </div>
    </article>
  );
}

const Sello = ({ className, children }: { className: string; children: React.ReactNode }) => (
  <span
    className={`-rotate-3 rounded-lg border-[1.5px] border-ink px-2.5 py-1 text-base font-semibold leading-tight shadow-[2px_2px_0_0_var(--color-ink)] ${className}`}
  >
    {children}
  </span>
);

function Medida({
  at,
  single,
  active,
  disabled,
  onClick,
}: {
  at: KioskPrice;
  single: boolean;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const cheaper = at.price < at.list;
  const inside = (
    <>
      <span className="block truncate text-sm font-medium leading-tight">
        {at.size.volume || at.size.label}
      </span>
      <span className="u-price mt-1 block whitespace-nowrap text-[1.05rem] portrait:text-base">{money(at.price)}</span>
      <s
        className={`u-price mt-1 block whitespace-nowrap text-[0.85rem] font-normal ${
          cheaper ? (active && !single ? "text-paper/75" : "text-ink/65") : "invisible"
        }`}
      >
        {money(at.list)}
      </s>
    </>
  );
  // Con una sola medida no hay nada que elegir: es el precio y ya.
  if (single) return <div className="min-h-[4.6rem] px-1 pt-2">{inside}</div>;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-[4.6rem] min-w-0 rounded-xl border-[1.5px] px-1 py-2 text-center transition-colors duration-100 ${
        active ? "border-ink bg-ink text-paper" : "border-ink/25 bg-white"
      } disabled:border-ink/15 disabled:bg-transparent disabled:text-ink/50`}
    >
      {inside}
    </button>
  );
}

/* ------------------------------------------------------------------ */

/**
 * Lo que sale al agregar de un toque: que quedó en el pedido y, sin tapar nada
 * ni obligar a contestar, que a esa bebida se le pueden echar adicionales.
 * Se va solo.
 */
export function Agregado({
  line,
  product,
  onToggle,
  onVerTodos,
  onClose,
}: {
  line: CartLine;
  product: Product;
  /** Echar o quitar un adicional a la bebida recién agregada. */
  onToggle: (name: string) => void;
  onVerTodos: () => void;
  onClose: () => void;
}) {
  const site = useSite();
  const extras = line.options?.extras ?? [];
  const discount = line.keySuffix === "dia" ? null : salePrice(product, line.options?.size, site).discount;
  // Los de menor precio primero: es una idea al paso, no una venta forzada.
  const ideas = useMemo(
    () => [...site.toppings].sort((a, b) => a.price - b.price).slice(0, 4),
    [site.toppings],
  );

  // Se cierra solo; cada toque le da más tiempo.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const t = setTimeout(() => close.current(), 9000);
    return () => clearTimeout(t);
  }, [line.key]);

  const size = site.sizes.find((s) => s.id === line.options?.size);
  return (
    <section
      role="status"
      className="sheet-in shrink-0 border-t-[1.5px] border-ink bg-paper-2 px-5 py-3 max-sm:px-3"
    >
      <div className="mx-auto flex max-w-[80rem] items-center gap-4 portrait:flex-wrap">
        <p className="flex min-w-0 items-center gap-3 text-lg font-medium leading-tight landscape:max-w-[17rem]">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-[1.5px] border-ink bg-matcha">
            <Icon name="check" className="h-5 w-5" />
          </span>
          <span>
            <span className="inline-block first-letter:uppercase">{line.name.trim()}</span>{" "}
            {size?.volume} en tu pedido
          </span>
        </p>
        {ideas.length > 0 ? (
          <div className="flex min-w-0 flex-1 items-center gap-2 flex-wrap portrait:order-3 portrait:basis-full">
            <span className="mr-1 shrink-0 text-lg portrait:basis-full">¿Le echamos algo?</span>
            {ideas.map((t, i) => {
              const on = extras.includes(t.name);
              return (
                <button
                  key={t.name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onToggle(t.name)}
                  className={`flex min-h-14 items-center gap-2.5 rounded-2xl border-[1.5px] border-ink px-3.5 py-1.5 text-left text-base font-medium leading-tight ${
                    on ? "bg-ube text-white" : "bg-white"
                  } ${
                    // En horizontal el cuarto no cabe en la fila; sigue en «Ver todos».
                    i === 3 && site.toppings.length > ideas.length ? "landscape:hidden" : ""
                  }`}
                >
                  <Icon name={on ? "check" : "plus"} className="h-5 w-5" />
                  <span>
                    <span className="block whitespace-nowrap">{t.name.trim()}</span>
                    <span className="block whitespace-nowrap text-sm font-normal">
                      +{money(extraPrice(t.price, discount))}
                    </span>
                  </span>
                </button>
              );
            })}
            {site.toppings.length > ideas.length ? (
              <button
                type="button"
                onClick={onVerTodos}
                className="h-14 shrink-0 px-2 text-base font-semibold underline underline-offset-4"
              >
                Ver todos
              </button>
            ) : null}
          </div>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar este aviso"
          className="ml-auto grid h-14 w-14 shrink-0 place-items-center rounded-full"
        >
          <Icon name="close" />
        </button>
      </div>
    </section>
  );
}

/** El pedido, siempre abajo: cuánto va, cuánto se ahorra y por dónde se sigue. */
export function MiPedido({ onVer }: { onVer: () => void }) {
  const { lines, count, subtotal, saved } = useCart();
  const site = useSite();
  return (
    <>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl border-[1.5px] border-ink bg-white">
          <Icon name="bag" className="h-7 w-7" />
          {count > 0 ? (
            <span className="absolute -right-2 -top-2 grid h-7 min-w-7 place-items-center rounded-full border-[1.5px] border-ink bg-mango px-1 text-sm font-bold">
              {count}
            </span>
          ) : null}
        </span>
        {count === 0 ? (
          <p className="text-lg leading-tight text-ink/70">Aquí se va armando tu pedido</p>
        ) : (
          <>
            <span className="flex min-w-0 overflow-hidden pl-1 max-sm:hidden" aria-hidden="true">
              {lines.slice(-5).map((l) => (
                <Foto key={l.key} line={l} products={site.products} className="-ml-1 h-14 w-11" />
              ))}
            </span>
            {saved > 0 ? (
              <span className="ml-1 whitespace-nowrap rounded-full border-[1.5px] border-ink bg-matcha px-3 py-1.5 text-base font-semibold max-sm:hidden">
                Ahorras {money(saved)}
              </span>
            ) : null}
          </>
        )}
      </div>
      <button
        type="button"
        onClick={onVer}
        disabled={count === 0}
        className="btn btn-mango h-16 shrink-0 px-7 text-xl max-sm:px-4 max-sm:text-base"
      >
        Ver mi pedido
        {count > 0 ? <span className="whitespace-nowrap">· {money(subtotal)}</span> : null}
      </button>
    </>
  );
}

/** La foto de una línea del pedido, encogida. */
export function Foto({
  line,
  products,
  className = "",
}: {
  line: CartLine;
  products: Product[];
  className?: string;
}) {
  const p = products.find((x) => x.id === line.productId);
  if (!p) return <SideArt className={className} />;
  return (
    <span className={`flex shrink-0 justify-center ${className}`}>
      <VesselArt
        uid={`linea-${line.key.replace(/[^\w-]/g, "")}`}
        vessel={p.vessel}
        color={p.color}
        ingredients={p.ingredients}
        media={p.media}
        sizes="80px"
        className="h-full w-auto"
        alt=""
      />
    </span>
  );
}
