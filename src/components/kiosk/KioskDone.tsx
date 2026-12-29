"use client";

import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/cart";
import type { TransferInfo } from "@/lib/transfer";
import type { Pago } from "./KioskCheckout";
import KioskTransfer from "./KioskTransfer";
import { Icon } from "./ui";

/** El pedido que se acaba de cerrar. */
export type Cerrado = { id: string; pagado: boolean; total: number; nombre: string; pago?: Pago };

/** Lo que se queda el número en pantalla antes de volver al inicio. */
const VOLVER_EN = 20;
/** Con una transferencia por hacer: lo que se tarda en abrir la app del banco y copiar la llave. */
const VOLVER_EN_TRANSFERENCIA = 180;

const CON: Partial<Record<Pago, string>> = {
  tarjeta: " con tarjeta",
  efectivo: " en efectivo",
  transferencia: " por transferencia",
};

/** El turno: el número, enorme, y lo único que falta por hacer. */
export default function KioskDone({
  pedido,
  transferencia,
  prueba,
  onSalir,
}: {
  pedido: Cerrado;
  /** A dónde transferir, si eso eligió y el equipo puso los datos. */
  transferencia: TransferInfo | null;
  prueba: boolean;
  onSalir: () => void;
}) {
  const [cuenta, setCuenta] = useState(transferencia ? VOLVER_EN_TRANSFERENCIA : VOLVER_EN);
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
  const min = Math.floor(cuenta / 60);
  const falta = min > 0 ? `${min}:${String(cuenta % 60).padStart(2, "0")}` : `${cuenta} s`;

  const numero = (
    <div className="pop-in w-full max-w-3xl rounded-[36px] border-[1.5px] border-ink bg-paper px-6 py-9 text-ink shadow-[10px_12px_0_0_var(--color-mango)]">
      <p className="text-2xl font-medium">Tu número es</p>
      <p
        className={`u-display mt-3 whitespace-nowrap leading-none ${
          transferencia
            ? "text-[clamp(3.5rem,15vmin,10rem)] landscape:text-[4.75rem]"
            : "text-[clamp(4rem,19vmin,13rem)]"
        }`}
      >
        {id}
      </p>
    </div>
  );
  const terminar = (
    <div>
      {prueba ? (
        <p className="mx-auto mb-6 w-fit rounded-full bg-pulp px-5 py-2.5 text-lg font-medium text-ink">
          Era una prueba: este pedido no existe.
        </p>
      ) : null}
      <button type="button" onClick={onSalir} className="btn btn-mango h-18 px-12 text-2xl">
        Terminar
      </button>
      <p className="mt-4 text-lg text-paper/75">La pantalla vuelve al inicio en <span className="whitespace-nowrap">{falta}</span></p>
    </div>
  );

  // Con datos que copiar hacen falta las dos cosas a la vista: el número y a dónde se manda.
  if (transferencia) {
    return (
      <main className="kiosk flex min-h-[calc(100dvh-var(--kiosk-top,0px))] items-center justify-center gap-8 bg-ink p-8 text-center text-paper portrait:flex-col max-sm:p-4">
        <div className="contents landscape:flex landscape:w-[21rem] landscape:shrink-0 landscape:flex-col landscape:items-center landscape:gap-9">
          {numero}
          <div className="portrait:order-3">{terminar}</div>
        </div>
        <KioskTransfer info={transferencia} total={total} />
      </main>
    );
  }

  return (
    <main className="kiosk flex min-h-[calc(100dvh-var(--kiosk-top,0px))] flex-col items-center justify-center gap-8 bg-ink p-6 text-center text-paper">
      {numero}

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
            {pagado ? "Pago recibido" : `Pasa a la caja y paga ${money(total)}`}
          </h1>
          <p className="mt-2.5 text-2xl leading-snug text-paper/85">
            {pagado
              ? `Ya no tienes que hacer nada más. Te llamamos${nombre ? `, ${nombre},` : ""} cuando esté listo.`
              : `Di tu número y paga${pago ? (CON[pago] ?? "") : ""}. Apenas pagues lo preparamos y te llamamos${nombre ? `, ${nombre}` : ""}.`}
          </p>
        </div>
      </div>

      {terminar}
    </main>
  );
}
