"use client";

import { useCart } from "../CartProvider";
import { useSite } from "../SiteProvider";
import { MAX_QTY, SIDE, SWEETNESS, fullPrice, money, sideLine, type CartLine } from "@/lib/cart";
import { Foto } from "./KioskMenu";
import { Extra } from "./KioskSheet";
import { Icon, Stepper } from "./ui";

/**
 * El pedido entero antes de pagar: qué lleva cada bebida, cambiarla o quitarla,
 * lo que se puede llevar aparte y la cuenta con lo que se ahorra.
 */
export default function KioskReview({
  onCambiar,
  onMenu,
}: {
  onCambiar: (line: CartLine) => void;
  onMenu: () => void;
}) {
  const site = useSite();
  const { lines, count, add, setQty, remove } = useCart();
  const ofrecer = site.sides.filter(
    (t) => !lines.some((l) => l.productId === SIDE && l.keySuffix === t.name),
  );

  if (count === 0) {
    return (
      <div className="grid min-h-0 flex-1 place-items-center p-8 text-center">
        <div>
          <Icon name="bag" className="mx-auto h-20 w-20 text-ink/60" />
          <h1 className="mt-5 text-5xl">Tu pedido está vacío</h1>
          <button type="button" onClick={onMenu} className="btn btn-mango mt-8 h-18 px-10 text-2xl">
            Ver el menú
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 portrait:flex-col">
      <div className="kiosk-scroll min-h-0 min-w-0 flex-1 px-6 pb-8 pt-6 max-sm:px-3">
        <h1 className="text-5xl">¿Está todo bien?</h1>
        <ul className="mt-5 grid gap-3">
          {lines.map((l) => (
            <Linea
              key={l.key}
              line={l}
              onCambiar={() => onCambiar(l)}
              onQty={(n) => setQty(l.key, n)}
              onQuitar={() => remove(l.key)}
            />
          ))}
        </ul>

        {ofrecer.length > 0 ? (
          <section className="mt-7 rounded-[26px] border-[1.5px] border-ink bg-pulp p-5">
            <h2 className="text-3xl">¿Algo aparte?</h2>
            <p className="mt-1.5 text-lg">No va dentro de la bebida: te lo entregamos al lado.</p>
            <div className="mt-4 grid grid-cols-2 gap-3 max-sm:grid-cols-1">
              {ofrecer.map((t) => (
                <Extra
                  key={t.name}
                  name={t.name}
                  price={t.price}
                  value={0}
                  onChange={(n) => add({ ...sideLine(t), qty: n, quiet: true })}
                />
              ))}
            </div>
          </section>
        ) : null}
      </div>

      <Cuenta />
    </div>
  );
}

/** La cuenta: lo que valdría, lo que se ahorra y lo que se paga. */
export function Cuenta({ children }: { children?: React.ReactNode }) {
  const { count, subtotal, saved } = useCart();
  return (
    <aside className="flex shrink-0 flex-col border-ink bg-[#fffdfb] landscape:w-[22rem] landscape:justify-end landscape:border-l-[1.5px] landscape:p-7 portrait:border-t-[1.5px] portrait:px-8 portrait:py-5 max-sm:px-4 max-sm:py-3">
      {children}
      {saved > 0 ? (
        <>
          <p className="flex items-baseline justify-between text-xl text-ink/75">
            <span>{count === 1 ? "1 producto" : `${count} productos`}</span>
            <s className="u-price font-normal">{money(subtotal + saved)}</s>
          </p>
          <p className="mt-3 flex items-center justify-between rounded-2xl border-[1.5px] border-ink bg-matcha px-4 py-3 text-xl font-semibold">
            <span>Te ahorras</span>
            <span className="u-price">{money(saved)}</span>
          </p>
        </>
      ) : (
        <p className="text-xl text-ink/75">{count === 1 ? "1 producto" : `${count} productos`}</p>
      )}
      <p className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="u-display text-3xl">Total</span>
        <span className="u-price text-5xl max-sm:text-3xl">{money(subtotal)}</span>
      </p>
    </aside>
  );
}

function Linea({
  line,
  onCambiar,
  onQty,
  onQuitar,
}: {
  line: CartLine;
  onCambiar: () => void;
  onQty: (n: number) => void;
  onQuitar: () => void;
}) {
  const site = useSite();
  const o = line.options;
  const size = site.sizes.find((s) => s.id === o?.size);
  const sweet = o && o.sweet !== "normal" ? SWEETNESS.find((s) => s.id === o.sweet)?.label : null;
  const full = fullPrice(line, site.toppings);
  const lado = line.productId === SIDE;

  return (
    <li className="card-ink card-still flex items-center gap-5 p-4 portrait:flex-wrap max-sm:gap-3">
      <Foto line={line} products={site.products} className="h-28 w-20" />
      <div className="min-w-0 flex-1 basis-56">
        <p className="u-display text-2xl leading-tight first-letter:uppercase">{line.name.trim()}</p>
        {lado ? (
          <p className="mt-1 text-lg text-ink/75">Va aparte</p>
        ) : (
          <>
            <p className="mt-1 text-lg leading-snug text-ink/75">
              {[size ? `${size.label} ${size.volume}` : null, o?.base, sweet].filter(Boolean).join(", ")}
            </p>
            {o && o.extras.length > 0 ? (
              <p className="mt-1 text-lg font-medium leading-snug text-ube-deep">
                Con {o.extras.map((e) => e.trim()).join(", ")}
              </p>
            ) : null}
          </>
        )}
        <div className="mt-2 flex gap-2">
          {!lado ? (
            <button
              type="button"
              onClick={onCambiar}
              aria-label={`Cambiar ${line.name.trim()}`}
              className="flex h-12 items-center gap-2 rounded-full border-[1.5px] border-ink/30 px-4 text-base font-medium"
            >
              <Icon name="edit" className="h-5 w-5" /> Cambiar
            </button>
          ) : null}
          <button
            type="button"
            onClick={onQuitar}
            aria-label={`Quitar ${line.name.trim()}`}
            className="flex h-12 items-center gap-2 rounded-full border-[1.5px] border-ink/30 px-4 text-base font-medium"
          >
            <Icon name="trash" className="h-5 w-5" /> Quitar
          </button>
        </div>
      </div>
      <Stepper value={line.qty} onChange={onQty} max={MAX_QTY} name={line.name.trim()} />
      <p className="w-28 shrink-0 text-right portrait:ml-auto">
        <span className="u-price block text-2xl">{money(line.unitPrice * line.qty)}</span>
        {full > line.unitPrice ? (
          <s className="u-price mt-1.5 block text-base font-normal text-ink/65">{money(full * line.qty)}</s>
        ) : null}
      </p>
    </li>
  );
}
