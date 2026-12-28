import type { Size } from "@/lib/content";
import { sizeNames } from "@/lib/cart";
import { percentLabel, type Discount } from "@/lib/discounts";

/** La etiqueta de «−15 %», pegada como una calcomanía en la tarjeta. */
export default function DiscountTag({
  discount,
  named = false,
  only,
}: {
  discount: Pick<Discount, "name" | "percent">;
  /** Con el nombre del descuento al lado, donde hay sitio para leerlo. */
  named?: boolean;
  /** Los tamaños en que rebaja, si no es en todos. */
  only?: Size[];
}) {
  return (
    <span className="inline-flex max-w-full -rotate-3 items-center gap-1.5 rounded-lg border-[1.5px] border-ink bg-mango px-2 py-1 text-[0.85rem] font-semibold leading-none text-ink shadow-[2px_2px_0_0_var(--color-ink)]">
      <span className="whitespace-nowrap">{percentLabel(discount)}</span>
      {only ? <span className="truncate font-medium">en {sizeNames(only)}</span> : null}
      {named ? <span className="truncate font-medium">{discount.name}</span> : null}
    </span>
  );
}
