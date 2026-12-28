"use client";

import { MaybeMoney, Num, Panel, Select, Text } from "./fields";
import { Photo } from "./ContentHome";
import { badOffers, daySizes, money, salePrice, sizesFor } from "@/lib/cart";
import type { Product } from "@/lib/content";
import type { DailyOffer, SiteContent } from "@/lib/site";

/**
 * Las tres bebidas del día, con un precio por tamaño de vaso.
 *
 * Al lado de cada precio va lo que cuesta esa misma medida en el menú: una
 * oferta sólo se entiende contra el vaso del que se está hablando.
 */

const QUICK = [10, 15, 20, 30];

/** Un porcentaje menos, a la centena de abajo. */
const less = (price: number, percent: number) => Math.floor((price * (100 - percent)) / 10000) * 100;

export default function DailyEditor({
  draft,
  onChange,
}: {
  draft: SiteContent;
  onChange: (patch: Pick<SiteContent, "dailyIds" | "dailyOffer">) => void;
}) {
  const bad = badOffers(draft);
  const { dailyIds, dailyOffer, products } = draft;

  /** El precio de cada tamaño con un porcentaje menos. */
  const cutAll = (p: Product, percent: number) =>
    Object.fromEntries(
      sizesFor(p, draft).map((s) => [s.id, less(salePrice(p, s.id, draft).price, percent)]),
    );

  const pick = (slot: number, id: string) => {
    const ids = [0, 1, 2].map((k) => (k === slot ? id : (dailyIds[k] ?? "")));
    const p = products.find((x) => x.id === id);
    onChange({
      dailyIds: ids,
      dailyOffer:
        !p || dailyOffer[id]
          ? dailyOffer
          : { ...dailyOffer, [id]: { price: 0, prices: cutAll(p, 15), left: 20, why: "" } },
    });
  };

  return (
    <>
      {[0, 1, 2].map((slot) => {
        const id = dailyIds[slot] ?? "";
        const product = products.find((p) => p.id === id);
        const offer: DailyOffer = dailyOffer[id] ?? { price: 0, prices: {}, left: 0, why: "" };
        const set = (patch: Partial<DailyOffer>) =>
          onChange({ dailyIds, dailyOffer: { ...dailyOffer, [id]: { ...offer, ...patch } } });
        const deals = product ? daySizes(product, offer, draft) : [];
        const now = Object.fromEntries(deals.map((d) => [d.size.id, d.price]));
        const wrong = bad.find((b) => b.id === id)?.sizes ?? [];
        const sold = product ? sizesFor(product, draft) : [];

        return (
          <Panel
            key={slot}
            title={product ? product.name : `Puesto ${slot + 1}`}
            thumb={product ? <Photo p={product} className="h-12 w-12" /> : null}
            meta={
              !product
                ? "Sin bebida"
                : wrong.length > 0
                  ? `No baja el precio en ${wrong.map((w) => w.size.volume).join(", ")}`
                  : deals.length === 0
                    ? "Sin precio del día: no sale en la tienda"
                    : deals.map((d) => `${d.size.volume} a ${money(d.price)}`).join(", ")
            }
            warn={Boolean(product) && (wrong.length > 0 || deals.length === 0)}
            defaultOpen
          >
            <Select
              label="Bebida"
              value={id}
              onChange={(v) => pick(slot, v)}
              options={[
                { value: "", label: "Ninguna" },
                ...products.map((p) => ({ value: p.id, label: p.name })),
              ]}
            />
            {product ? (
              <>
                <div>
                  <h3 className="font-semibold">¿A cuánto queda hoy cada medida?</h3>
                  <p className="mt-0.5 leading-snug text-ink/70">
                    La que dejes vacía se vende a su precio normal.
                  </p>
                  {sold.length === 0 ? (
                    <p className="mt-2 text-mango-deep">
                      Esta bebida no tiene precio en ninguna medida. Pónselo en «Menú».
                    </p>
                  ) : (
                    <>
                      <ul className="mt-3 divide-y-[1.5px] divide-ink/10 border-y-[1.5px] border-ink/10">
                        {sold.map((s) => {
                          const normal = salePrice(product, s.id, draft).price;
                          const w = wrong.find((x) => x.size.id === s.id);
                          const price = now[s.id];
                          return (
                            <li
                              key={s.id}
                              className="grid items-center gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[8.5rem_11rem_minmax(0,1fr)]"
                            >
                              <p className="leading-tight">
                                <span className="font-semibold">{s.volume}</span>{" "}
                                <span className="text-ink/70">{s.label}</span>
                                <span className="block text-[0.92rem] text-ink/70">
                                  Normal: {money(normal)}
                                </span>
                              </p>
                              <MaybeMoney
                                label={`Precio del día en ${s.volume}`}
                                hideLabel
                                value={price}
                                placeholder="Sin oferta"
                                onChange={(v) => {
                                  const prices = { ...now };
                                  if (v === undefined) delete prices[s.id];
                                  else prices[s.id] = v;
                                  set({ prices });
                                }}
                              />
                              <p
                                role={w ? "status" : undefined}
                                className={`leading-snug ${w ? "font-medium text-mango-deep" : "text-ink/75"}`}
                              >
                                {price === undefined
                                  ? "Sin oferta"
                                  : w
                                    ? w.over > 0
                                      ? `Cuesta ${money(w.over)} más que lo normal. Ponle menos de ${money(normal)}.`
                                      : `Cuesta lo mismo que siempre. Ponle menos de ${money(normal)}.`
                                    : `Baja ${money(normal - price)} (${Math.round((1 - price / normal) * 100)} %)`}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="text-ink/75">Bajarlas todas:</span>
                        {QUICK.map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => set({ prices: cutAll(product, n) })}
                            aria-label={`Bajar todas un ${n} por ciento`}
                            className="min-h-11 rounded-xl border-[1.5px] border-ink/25 bg-white px-3 font-medium hover:border-ink"
                          >
                            {n} %
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
                <Num
                  label="Cuántas quedan, entre todas las medidas"
                  value={offer.left}
                  onChange={(v) => set({ left: v })}
                />
                <Text
                  label="Por qué está de oferta (opcional)"
                  value={offer.why}
                  onChange={(v) => set({ why: v })}
                  placeholder="Llegó fruta esta mañana"
                />
              </>
            ) : null}
          </Panel>
        );
      })}
    </>
  );
}
