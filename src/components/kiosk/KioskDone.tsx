"use client";

import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/cart";
import type { Pago } from "./KioskCheckout";
import { Icon } from "./ui";

/** El pedido que se acaba de cerrar. */
export type Cerrado = { id: string; pagado: boolean; total: number; nombre: string; pago?: Pago };

/** Lo que se queda el número en pantalla antes de volver al inicio. */
const VOLVER_EN = 20;

const CON: Partial<Record<Pago, string>> = {
  tarjeta: " con tarjeta",
  efectivo: " en efectivo",
  transferencia: " por transferencia",
};

/** El turno: el número, enorme, y lo único que falta por hacer. */
export default function KioskDone({
  pedido,
  prueba,
  onSalir,
}: {
  pedido: Cerrado;
  prueba: boolean;
  onSalir: () => void;
}) {
  const [cuenta, setCuenta] = useState(VOLVER_EN);
  const salir = useRef(onSalir);
  useEffect(() => {
    salir.current = onSalir;
  });
  useEffect(() => {
    if (cuenta <= 0) {
      salir.current();
      return;
    }
    const t = setTimeout(() => setCuenta((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cuenta]);

  const { id, pagado, total, nombre, pago } = pedido;
  return (
    <main className="kiosk flex min-h-[calc(100dvh-var(--kiosk-top,0px))] flex-col items-center justify-center gap-8 bg-ink p-6 text-center text-paper">
      <div className="pop-in w-full max-w-3xl rounded-[36px] border-[1.5px] border-ink bg-paper px-6 py-9 text-ink shadow-[10px_12px_0_0_var(--color-mango)]">
        <p className="text-2xl font-medium">Tu número es</p>
        <p className="u-display mt-3 whitespace-nowrap text-[clamp(4rem,19vmin,13rem)] leading-none">{id}</p>
      </div>

      <div className="flex max-w-3xl items-center gap-5 text-left">
        <span
          className={`grid h-20 w-20 shrink-0 place-items-center rounded-full text-ink ${
            pagado ? "bg-matcha" : "bg-pulp"
          }`}
        >
          <Icon name={pagado ? "check" : "cash"} className="h-11 w-11" />
        </span>
        <div>
          <h1 className="text-4xl">
            {pagado ? "Pago recibido" : `Ahora paga ${money(total)} en la barra`}
          </h1>
          <p className="mt-2.5 text-2xl leading-snug text-paper/85">
            {pagado
              ? `Ya no tienes que hacer nada más. Te llamamos${nombre ? `, ${nombre},` : ""} cuando esté listo.`
              : `Di tu número y paga${pago ? (CON[pago] ?? "") : ""}. Apenas pagues lo preparamos y te llamamos${nombre ? `, ${nombre}` : ""}.`}
          </p>
        </div>
      </div>

      {prueba ? (
        <p className="rounded-full bg-pulp px-5 py-2.5 text-lg font-medium text-ink">
          Era una prueba: este pedido no existe.
        </p>
      ) : null}

      <div>
        <button type="button" onClick={onSalir} className="btn btn-mango h-18 px-12 text-2xl">
          Terminar
        </button>
        <p className="mt-4 text-lg text-paper/75">La pantalla vuelve al inicio en {cuenta} s</p>
      </div>
    </main>
  );
}
