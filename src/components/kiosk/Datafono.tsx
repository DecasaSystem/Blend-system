import { money } from "@/lib/cart";

/** El datáfono dibujado, con el valor en su pantalla: que se sepa a cuál aparato mirar. */
export default function Datafono({ total }: { total: number }) {
  return (
    <div
      className="shrink-0 rounded-[32px] border-[1.5px] border-ink bg-white px-10 pb-8 pt-9 text-center portrait:pb-5 portrait:pt-6 shadow-[8px_10px_0_0_var(--color-mango)] portrait:order-2"
      role="img"
      aria-label={`El datáfono muestra ${money(total)}`}
    >
      <div className="relative mx-auto h-[23rem] w-[17rem]">
        {/* La tarjeta, entrando por abajo. */}
        <div className="card-tap absolute inset-x-[3.2rem] bottom-0 h-32 rounded-2xl border-[1.5px] border-ink bg-ube">
          <span className="absolute bottom-4 left-4 h-7 w-9 rounded-md border-[1.5px] border-ink bg-pulp" />
        </div>
        <div className="absolute inset-x-6 top-0 h-[18.5rem] rounded-[30px] border-[1.5px] border-ink bg-ink p-3.5">
          <div className="grid h-full place-content-center justify-items-center rounded-[18px] bg-paper px-2">
            <span className="text-lg font-medium text-ink/75">Total</span>
            <span className="u-price mt-1 whitespace-nowrap text-[2.1rem] leading-none">{money(total)}</span>
            <svg viewBox="0 0 24 24" className="mt-5 h-14 w-14" aria-hidden="true">
              <path
                d="M7 9.500a5 5 0 0 1 0 5M10.500 7a9 9 0 0 1 0 10M14 4.500a13 13 0 0 1 0 15"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
      </div>
      <p className="mt-5 text-xl font-semibold portrait:mt-3">Mira el datáfono</p>
    </div>
  );
}
